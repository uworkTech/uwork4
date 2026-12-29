import {loopforge} from './loopforge.mjs'
import {execFileSync} from 'node:child_process'
import {isAbsolute} from 'node:path'
import {agentCatalog} from './agents'
import {Database} from 'bun:sqlite'
import {readFileSync} from 'node:fs'
import {dataDirectory,settings} from './settings.mjs'
import {join} from 'node:path'
import {createHash} from 'node:crypto'
import {createBoard} from './board'
import {forge,stdioExecutor} from './forge.mjs'
import {oneDevCheck} from './onedev.mjs'

const digest=value=>createHash('sha256').update(value).digest('hex')

// Inspect objects at the pinned commit, without checking out or running tool code.
function checkTools(agent,dir){
 if(!agent?.tools)return
 if(typeof dir!=='string'||!isAbsolute(dir))throw Error('请配置工具仓库 toolsDir 绝对路径')
 const git=(...args)=>{
  try{
   return execFileSync('git',['--no-replace-objects','-C',dir,...args],{
    encoding:'utf8',timeout:10000,stdio:['ignore','pipe','ignore'],
    env:{PATH:process.env.PATH,HOME:process.env.HOME,GIT_NO_LAZY_FETCH:'1',GIT_CEILING_DIRECTORIES:dir}
   }).trimEnd()
  }catch{throw Error('工具仓库或提交不可用')}
 }
 if(git('rev-parse','--show-prefix')||git('cat-file','-t',agent.tools)!=='commit')throw Error('请检查工具仓库根目录和提交')
 const paths=[...agent.skills.map(k=>'skills/'+k+'/SKILL.md'),...agent.mcp.map(k=>'mcp/'+k)]
 if(!paths.length)return
 const files=new Map(git('ls-tree',agent.tools,'--',...paths).split('\n').map(line=>{
  const [info,path]=line.split('\t')
  return [path,info.split(' ')[0]]
 }))
 for(const path of paths){
  const mode=files.get(path)
  if(path.startsWith('mcp/')?mode!=='040000':!['100644','100755'].includes(mode))throw Error('工具提交中缺少 '+path)
 }
}

// This command is the only consumer of dispatch.json. No server route accepts a command.
export async function dispatch(db:Database,bindings,action:string,id:string,version:number,readHead?,recoveryId?:string){
 if(!['plan','run','resume'].includes(action)||!/^fb_[a-z0-9_]+$/.test(id)||!Number.isSafeInteger(version)||version<1)
  throw Error('用法 bun dispatch.ts plan|run|resume 工单ID 工单版本')
 const handle=createBoard(db,{agents:agentCatalog(db)})
 async function board(input,verified?){
  const res=await handle(new Request('http://localhost/board',{method:'POST',
   headers:{'Content-Type':'application/json'},body:JSON.stringify({id,version,...input})}),{verified})
  const result=await res.json()
  if(!res.ok)throw Error(result.error||'工单更新失败')
  return result
 }
 const task=await board({action:'exportTask'})
 const {key,repo}=task.design
 const config=bindings?.[key]
 if(!config||config.repo!==repo)throw Error('项目尚未绑定执行器或仓库不匹配')
 const remote=forge(config)
 const check=Object.hasOwn(config,'oneDevCheck')?oneDevCheck(config):null
 const {agent:assigned}=task
 const selected=assigned?config.executors?.[assigned.executor]:config.executor
 if(assigned&&(!selected||!Object.hasOwn(config.executors,assigned.executor)))throw Error('项目未配置指定执行器')
 if(selected?.type&&!['stdio','loopforge'].includes(selected.type))throw Error('未知执行器类型')
 const workflow=selected?.type==='loopforge'?loopforge(selected):null
 if(recoveryId!==undefined&&(action!=='resume'||!workflow||!/^run-\d+$/.test(recoveryId)))
  throw Error('只允许恢复指定的 LoopForge 运行')
 const execute=workflow?null:stdioExecutor(selected)
 if(action!=='resume')checkTools(assigned,config.toolsDir)
 const ref=task.ref,binding=digest(JSON.stringify(config))
 if(action==='plan')return {id,version,project:key,designVersion:task.design.version,repo,provider:config.provider,ref,adapter:workflow?'loopforge':'stdio',
  ...(assigned?{agentRef:assigned.key+'@'+assigned.version,agentDigest:assigned.digest,executor:assigned.executor,tools:assigned.tools}:{})}
 db.run(`CREATE TABLE IF NOT EXISTS local_dispatches(
  ref TEXT PRIMARY KEY, binding TEXT NOT NULL, candidate TEXT, created TEXT NOT NULL)`)
 let candidate,runId,recovering=false
 // Only advance the state we actually observed. A slow POST must not overwrite
 // an operator's verified recovery or a receipt saved by a concurrent resume.
 const journal=(value,expected=null)=>{
  const saved=db.run('UPDATE local_dispatches SET candidate=? WHERE ref=? AND binding=? AND candidate IS ?',
   [JSON.stringify(value),ref,binding,expected===null?null:JSON.stringify(expected)])
  if(saved.changes!==1)throw Error('运行绑定已变化，请刷新后核对')
 }
 if(action==='run'){
  // Commit the attempt before starting an external process. Never silently rerun it on timeout.
  const claim=db.run('INSERT OR IGNORE INTO local_dispatches VALUES (?,?,NULL,?)',[ref,binding,new Date().toISOString()])
  if(!claim.changes)throw Error('该版本已派发，请用 resume 核对已有结果')
  const latest=await board({action:'exportTask'})
  if(latest.ref!==ref)throw Error('任务已变化，请重新核对')
  if(workflow){
   runId=await workflow.start(task,()=>journal({submitting:true}))
   journal({pending:runId},{submitting:true})
  }
 }else{
  const row=db.query('SELECT binding,candidate FROM local_dispatches WHERE ref=?').get(ref) as any
  if(!row?.candidate)throw Error('没有可恢复的结果，请先核对外部任务')
  if(row.binding!==binding)throw Error('派发后配置已变化，请先核对原配置')
  candidate=JSON.parse(row.candidate)
  if(workflow&&candidate.submitting){
   if(!recoveryId)throw Error('派发结果未知，请先核对远端运行编号，再用 resume 指定原运行')
   recovering=true
   runId=recoveryId
   candidate=null
  }else if(recoveryId)throw Error('不能替换已有运行编号')
  if(workflow&&candidate?.pending){runId=candidate.pending;candidate=null}
 }
 if(!candidate){
  const report=workflow?await workflow.read(task,runId,()=>{
   if(!recovering)return
   journal({pending:runId},{submitting:true})
  }):null
  if(workflow&&!report)return {id,version,runId,pending:true,next:'resume'}
  const result=workflow?report.result:execute(task)
  if(result?.schema!=='uwork4.result.v1'||result.ref!==ref)throw Error('执行器返回的任务版本不符')
  if(task.agent&&result.agentDigest!==task.agent.digest)throw Error('执行器未确认指定的 Agent 定义指纹')
  const {number,head,agent,agentVersion,summary,tokens,wallMs,toolCalls,session}=result
  const {delivery}=remote.review(number)
  if(session!=null&&(typeof session!=='string'||session.length>500))throw Error('会话字段无效')
  candidate={number,head,runId,sessions:report?.sessions??(session?[digest(session).slice(0,20)]:[]),
   ...(report?{usage:{roles:report.roles,reworks:report.reworks,usd:report.usd}}:{}),
   receipt:{schema:'uwork4.receipt.v1',ref,delivery,agent,agentVersion,agentDigest:task.agent?.digest,summary,tokens,wallMs,toolCalls}}
  journal(candidate,workflow?{pending:runId}:null)
 }
 const review=remote.verify(candidate.number,candidate.head,readHead)
 if(check){
  review.oneDev=await check(candidate.number,candidate.head)
  // The PR may have moved during the API reads.
  remote.verify(candidate.number,candidate.head,readHead)
 }
 // Re-check the current version and dependencies inside the existing receipt transaction.
 const result=await board({action:'importReceipt',receipt:candidate.receipt},{...review,sessions:candidate.sessions,
  workflowRun:candidate.runId,workflowUsage:candidate.usage})
 return {...result,delivery:review.delivery,head:review.head,...(check?{oneDev:review.oneDev}:{})}
}

if(import.meta.main){
 const dir=dataDirectory()
 const [action,id,version,recoveryId]=process.argv.slice(2)
 let db
 try{
  const bindings=JSON.parse(readFileSync(settings(dir).dispatchFile||join(dir,'dispatch.json'),'utf8'))
  db=new Database(join(dir,'workbench.sqlite'),{readwrite:true,create:false})
  db.exec('PRAGMA foreign_keys=ON; PRAGMA busy_timeout=3000')
  console.log(JSON.stringify(await dispatch(db,bindings,action,id,Number(version),undefined,recoveryId)))
 }catch(err){
  console.error(err instanceof SyntaxError?'请检查 dispatch.json 格式':err.message)
  process.exitCode=1
 }finally{db?.close()}
}
