import {readFileSync} from 'node:fs'
import {isAbsolute} from 'node:path'
import {createHash} from 'node:crypto'

const key=s=>typeof s==='string'&&/^[a-zA-Z0-9][\w-]{0,127}$/.test(s)
const count=n=>Number.isSafeInteger(n)&&n>=0?n:null

export function receipt(run,profile){
 const nodes=Object.values(run.nodes||{}).filter(n=>n.sessionId||n.model)
 const calls=nodes.map(n=>count(n.toolCalls))
 const sessions=nodes.filter(n=>typeof n.sessionId==='string'&&n.sessionId)
  .map(n=>createHash('sha256').update(n.sessionId).digest('hex').slice(0,20))
 const roles=Object.entries(run.nodes||{}).filter(([,n])=>n.sessionId||n.model).map(([role,n])=>{
  const wallMs=Date.parse(n.finishedAt)-Date.parse(n.startedAt)
  return {role,tokens:count(n.usage?.totalTokens),wallMs:count(wallMs),reworks:count(n.reworkCount),toolCalls:count(n.toolCalls)}
 })
 return {run:run.id,roles,profile,tokens:count(run.usage?.totalTokens),
  wallMs:count(run.timing?.wallMs),reworks:count((run.nodes?.draft||run.nodes?.developer)?.reworkCount),
  usd:run.usage?.costStatus==='reported'&&Number.isFinite(run.usage.costUsd)&&run.usage.costUsd>=0?run.usage.costUsd:null,
  toolCalls:calls.length&&calls.every(n=>n!==null)?count(calls.reduce((a,b)=>a+b,0)):null,
  sessions:[...new Set(sessions)]}
}

// Each client owns a session. Never replay a mutation on a transport error.
export function loopforgeApi(origin,credentials,send=fetch){
 const url=new URL(origin)
 if(url.origin!==origin||!['https:','http:'].includes(url.protocol))throw Error('LoopForge 根地址无效')
 let cookie
 async function request(path,body,method){
  const res=await send(origin+'/api/'+path,{method,redirect:'error',signal:AbortSignal.timeout(30000),
   headers:{Origin:origin,'Content-Type':'application/json',...(cookie?{Cookie:cookie}:{})},
   body:body===undefined?undefined:JSON.stringify(body)})
  if(res.status===401)cookie=null
  if(!res.ok)throw Object.assign(Error('LoopForge 请求失败 HTTP '+res.status),{status:res.status})
  return res
 }
 return async function api(path,body,method=body?'PUT':'GET',binary=false){
  if(!cookie){
   const login=await request('auth/password',credentials(),'POST')
   cookie=login.headers.get('set-cookie')?.split(';')[0]
   if(!cookie)throw Error('LoopForge 登录未返回会话')
  }
  const response=await request(path,body,method)
  if(binary)return Buffer.from(await response.arrayBuffer())
  return path.includes('/artifacts/')?response.text():response.json()
 }
}

const runId=id=>typeof id==='string'&&/^run-\d+$/.test(id)
const bound=(snapshot,{workflowId,projectId,sandboxProfileId})=>snapshot?.id===workflowId&&
 snapshot.projectId===projectId&&snapshot.sandboxProfileId===sandboxProfileId

export function matchesRun(run,id,config,input){
 return runId(id)&&run?.id===id&&run.workflowId===config.workflowId&&run.input===input&&
  bound(run.workflowSnapshot,config)
}

export async function submitRun(api,{projectId,workflowId},input){
 if(!key(projectId)||!key(workflowId)||typeof input!=='string')throw Error('运行参数无效')
 const run=await api('runs',{projectId,workflowId,input},'POST')
 if(!runId(run?.id))throw Error('无法确认运行编号，请核对外部任务')
 return run
}

// A pre-provisioned workflow must produce one delivery artifact. No workflow edits or approval calls.
export function loopforge(config){
 const {origin,projectId,workflowId,sandboxProfileId,credentialsFile,nodeId='verify'}=config
 const url=new URL(origin)
 if(url.origin!==origin||url.protocol!=='https:'&&!(url.protocol==='http:'&&url.hostname==='127.0.0.1')||
    ![projectId,workflowId,sandboxProfileId,nodeId].every(key)||typeof credentialsFile!=='string'||!isAbsolute(credentialsFile))
  throw Error('请检查 LoopForge 根地址、工作流、沙箱和凭据文件路径')
 const api=loopforgeApi(origin,()=>{
  try{return JSON.parse(readFileSync(credentialsFile,'utf8'))}
  catch{throw Error('无法读取 LoopForge 凭据')}
 })
 async function start(task,beforeSend){
  const workflows=await api('workflows')
  if(!Array.isArray(workflows)||workflows.filter(w=>w.id===workflowId).length!==1||!workflows.some(w=>bound(w,config)))
   throw Error('LoopForge 项目或沙箱不匹配')
  beforeSend?.()
  return (await submitRun(api,config,JSON.stringify(task))).id
 }
 async function read(task,id,onVerified){
  if(!runId(id))throw Error('无效运行编号')
  const run=await api('runs/'+id)
  if(!matchesRun(run,id,config,JSON.stringify(task)))throw Error('LoopForge 运行来源不匹配')
  onVerified?.()
  if(['failed','cancelled','canceled','rejected'].includes(run.status))throw Error('LoopForge 运行未成功 '+id)
  if(run.status!=='succeeded')return null
  const node=run.nodes?.[nodeId]
  const files=(run.artifacts||[]).filter(a=>!a.stale&&a.runId===id&&a.name==='delivery'&&
   a.nodeId===nodeId&&a.attempt===node?.attempt)
  const [file]=files
  if(node?.status!=='succeeded'||!(count(node.attempt)>0)||files.length!==1||!/^artifact-[\w-]+$/.test(file.id)||
     !(count(file.size)>0)||file.size>32768)throw Error('缺少唯一有效的 delivery 回执')
  const raw=await api('runs/'+id+'/artifacts/'+file.id,undefined,'GET',true)
  if(raw.length!==file.size||createHash('sha256').update(raw).digest('hex')!==file.sha256)
   throw Error('交付回执大小或 SHA-256 不符')
  let result
  try{result=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(raw))}
  catch{throw Error('交付回执格式无效')}
  const {tokens,wallMs,toolCalls,sessions,roles,reworks,usd}=receipt(run)
  return {result:{...result,session:undefined,tokens,wallMs,toolCalls},sessions,roles,reworks,usd}
 }
 return {start,read}
}
