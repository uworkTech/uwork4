import type {Database} from 'bun:sqlite'
import {createHash} from 'node:crypto'
import {agentCatalog} from '../workspace/agents'
import {createBoard} from '../board'
import {forge} from '../integrations/forge.mjs'
import {loopforge} from '../integrations/loopforge.mjs'
import {oneDevCheck} from '../integrations/onedev.mjs'
import {stdioExecutor} from '../integrations/stdio.mjs'
import {dispatchJournal} from './journal'
import {checkTools} from './tools'

const digest=value=>createHash('sha256').update(value).digest('hex')

export async function dispatch(db:Database,bindings,action:string,id:string,version:number,readHead?,recoveryId?:string,checkpoint?:()=>void,bundledRead?){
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
 const remote=forge(config,bundledRead)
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
 const journal=dispatchJournal(db,ref,binding,checkpoint)
 let candidate,runId,recovering=false
 if(action==='run'){
  journal.claim()
  const latest=await board({action:'exportTask'})
  if(latest.ref!==ref)throw Error('任务已变化，请重新核对')
  if(workflow){
   runId=await workflow.start(task,()=>journal.record({submitting:true}))
   journal.record({pending:runId},{submitting:true})
  }
 }else{
  candidate=journal.resume()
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
   journal.record({pending:runId},{submitting:true})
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
  journal.record(candidate,workflow?{pending:runId}:null)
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
