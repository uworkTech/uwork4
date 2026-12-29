import {readFileSync} from 'node:fs'
import {isAbsolute} from 'node:path'

const id=n=>Number.isSafeInteger(n)&&n>0
const sha=s=>typeof s==='string'&&/^[0-9a-f]{40}$/.test(s)
const branch=s=>typeof s==='string'&&s.length<=200&&s.split('/').every(part=>/^[\w][\w.-]*$/.test(part)&&!part.includes('..')&&!part.endsWith('.')&&!part.endsWith('.lock'))
const strategy='CREATE_MERGE_COMMIT'
export class BindingError extends Error {}

// Scope every operation to a trusted binding, including project-local PR numbers.
export function oneDev(target,request,{write=false,merge=false}={}){
 const {repo,oneDev:project,branch:base,ci}=target
 if(!id(project)||!branch(base)||!branch(repo)||!repo.includes('/')||typeof ci!=='string'||!ci.trim())
  throw Error('OneDev 项目绑定无效')
 async function checkProject(){
  const query=encodeURIComponent('"Path" is "'+repo+'"')
  const rows=await request('projects?offset=0&count=2&query='+query)
  if(rows.length!==1||rows[0].id!==project||rows[0].pendingDelete)throw Error('OneDev 仓库绑定不匹配')
 }
 // The server returns newest first. Never infer absence from a truncated history.
 async function find(kind,match){
  for(let offset=0;offset<2000;offset+=100){
   const page=await request(kind+'?offset='+offset+'&count=100')
   if(!Array.isArray(page))throw Error('OneDev 列表返回无效')
   const found=page.find(match)
   if(found||page.length<100)return found
  }
  throw Error('查询超过上限，请核对 OneDev 记录')
 }
 const belongs=p=>p.targetProjectId===project&&p.sourceProjectId===project&&p.targetBranch===base
 async function pull(ref){
  if(!id(ref.number)||ref.id!=null&&!id(ref.id))throw Error('PR 编号无效')
  const p=ref.id?await request('pulls/'+ref.id):
   await find('pulls',item=>item.targetProjectId===project&&item.number===ref.number)
  if(!p||!belongs(p)||!id(p.id)||p.number!==ref.number||ref.id!=null&&p.id!==ref.id||
     ref.sourceBranch!=null&&p.sourceBranch!==ref.sourceBranch)throw new BindingError('PR 来源不匹配')
  return p
 }
 async function open({sourceBranch,title,description},beforeSend){
  if(!write||!branch(sourceBranch)||sourceBranch===base)throw Error('不允许创建此 PR')
  await checkProject()
  let p=await find('pulls',item=>belongs(item)&&item.sourceBranch===sourceBranch)
  if(!p){
   // Caller journals intent before POST. On a lost response only lookup is allowed.
   if(await beforeSend()!==true)return null
   const created=await request('pulls',{sourceProjectId:project,targetProjectId:project,
    sourceBranch,targetBranch:base,title,description,mergeStrategy:strategy})
   if(!id(created))throw Error('PR 创建结果未知')
   p=await request('pulls/'+created)
   if(p.id!==created)throw Error('PR 编号不匹配')
  }
  if(!belongs(p)||p.sourceBranch!==sourceBranch||!id(p.number)||!id(p.id))throw Error('PR 来源不匹配')
  return {number:p.number,id:p.id}
 }
 function build(hash,p){
  if(!sha(hash))return null
  const ref=p?'refs/pulls/'+p.number+'/merge':'refs/heads/'+base
  return find('builds',b=>b.projectId===project&&b.jobName===ci&&b.commitHash===hash&&
   (p?b.requestId===p.id:b.requestId==null)&&b.refName===ref&&id(b.number))
 }
 async function inspect(ref){
  const p=await pull(ref)
  const path='pulls/'+p.id+'/'
  const [updates,reviews,run]=await Promise.all([request(path+'updates'),request(path+'reviews'),build(p.buildCommitHash,p)])
  const head=updates.sort((a,b)=>b.id-a.id)[0]?.headCommitHash
  if(!sha(head)||!Array.isArray(reviews))throw Error('OneDev 审查记录不完整')
  const preview=p.status==='MERGED'||p.status==='OPEN'&&run?.status==='SUCCESSFUL'?await request(path+'merge-preview'):null
  return {p,head,preview,build:run,reviews:reviews.map(r=>({user:r.userId,status:r.status,at:r.statusDate}))}
 }
 async function submit(ref,proof,message,commitOnce){
  if(!write||!merge||!id(ref.id)||!branch(ref.sourceBranch)||!sha(proof?.base)||!sha(proof?.head)||
     !sha(proof?.preview)||!id(proof?.build)||proof.pr!==ref.number)throw Error('缺少合并授权或审查依据')
  await checkProject()
  const state=await inspect(ref)
  const {p,preview}=state
  if(p.status!=='OPEN'||p.mergeStrategy!==strategy||!ready(state,proof.head)||
     preview.targetHeadCommitHash!==proof.base||preview.mergeStrategy!==strategy||
     preview.mergeCommitHash!==proof.preview||state.build.number!==proof.build)
   throw Error('OneDev 审查、CI 或预合并版本已变化')
  await commitOnce(()=>request('pulls/'+p.id+'/merge',message))
 }
 return {checkProject,open,inspect,submit,mainBuild:hash=>build(hash,null)}
}

function ready({p,head,build,reviews,preview},expected){
 return !p.checkError&&head===expected&&build?.status==='SUCCESSFUL'&&preview?.headCommitHash===head&&
  preview.mergeCommitHash===build.commitHash&&sha(preview.targetHeadCommitHash)&&
  reviews.every(r=>['APPROVED','EXCLUDED'].includes(r.status))
}

// Optional extra verification for the single-user CLI. No write-capable transport.
export function oneDevCheck(config,send=fetch){
 const {projectId,branch,ci,credentialsFile}=config.oneDevCheck||{}
 const origin=new URL(config.origin)
 if(config.provider!=='onedev'||origin.origin!==config.origin||
    !(origin.protocol==='https:'||origin.protocol==='http:'&&origin.hostname==='127.0.0.1')||
    typeof credentialsFile!=='string'||!isAbsolute(credentialsFile))throw Error('请核对 OneDev 地址与凭据路径')
 const adapter=oneDev({repo:config.repo,oneDev:projectId,branch,ci},async path=>{
  let bot
  try{bot=JSON.parse(readFileSync(credentialsFile,'utf8'))}catch{throw Error('无法读取 OneDev 凭据')}
  if(!bot?.name||!bot.password)throw Error('OneDev 凭据不完整')
  const auth='Basic '+Buffer.from(bot.name+':'+bot.password).toString('base64')
  const res=await send(origin.origin+'/~api/'+path,{method:'GET',headers:{Authorization:auth},
   redirect:'error',signal:AbortSignal.timeout(30000)})
  if(!res.ok)throw Error('OneDev 核对失败 HTTP '+res.status)
  return res.json()
 })
 return async(number,head)=>{
  await adapter.checkProject()
  const state=await adapter.inspect({number})
  const {p,preview,build,reviews}=state
  if(!['OPEN','MERGED'].includes(p.status)||state.head!==head||p.checkError||!sha(head))
   throw Error('OneDev 请求状态或提交不匹配')
  if(reviews.some(r=>!['APPROVED','EXCLUDED'].includes(r.status)))throw Error('OneDev 仍有审阅意见待处理')
  if(p.status==='OPEN'&&!ready(state,head))throw Error('OneDev 预合并 CI 未通过或版本不一致')
  const main=p.status==='MERGED'?await adapter.mainBuild(preview?.mergeCommitHash):null
  if(p.status==='MERGED'&&(preview?.headCommitHash!==head||main?.status!=='SUCCESSFUL'))
   throw Error('OneDev 合并提交或主线 CI 尚未核实')
  const checked=main||build
  return {status:p.status,build:checked.number,commit:checked.commitHash,approvals:reviews.filter(r=>r.status==='APPROVED').length}
 }
}
