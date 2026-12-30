import {readFileSync,writeFileSync,renameSync,rmSync} from 'node:fs'
import {join} from 'node:path'
import {loopforgeApi} from '../config/loopforge-api.mjs'

type Model = {baseURL:string,model:string,apiKey:string}
type Workflow = {origin:string,name:string,password:string,workflowId:string,projectId:string,sandboxProfileId:string}
const valid=(s:unknown,n=128):s is string=>typeof s==='string'&&s.trim()!==''&&s.length<=n&&!/[\x00-\x1f]/.test(s)
const id=(s:unknown)=>valid(s)&&/^[\w-]+$/.test(s)

function read<T>(path:string):T|undefined{
 try{return JSON.parse(readFileSync(path,'utf8'))}
 catch(error){if(error.code!=='ENOENT')throw error}
}
function save(path:string,value:unknown){
 const temp=path+'.'+crypto.randomUUID()
 writeFileSync(temp,JSON.stringify(value),{mode:0o600,flag:'wx'})
 renameSync(temp,path)
}

// A saved credential may never be reused at another endpoint.
function endpoint(raw:string,allowed?:string){
 if(!valid(raw,512))throw Error()
 const url=new URL(raw)
 if(url.username||url.password||url.search||url.hash||url.href.replace(/\/$/,'')!==raw.replace(/\/$/,'')||
   (url.protocol!=='https:'&&!(url.protocol==='http:'&&(url.origin===allowed||url.hostname==='127.0.0.1'))))throw Error()
 return raw.replace(/\/$/,'')
}
export function workflowBinding(dir:string){
 const credentialsFile=join(dir,'loopforge.json')
 const value=read<Workflow>(credentialsFile)
 if(!value)throw Error('请先配置 LoopForge')
 const {origin,name,workflowId,projectId,sandboxProfileId}=value
 return {type:'loopforge',profile:'saved',credentialsFile,origin,account:name,workflowId,projectId,sandboxProfileId}
}

async function generate(cfg:Model,brief:string,send:typeof fetch){
 const response=await send(cfg.baseURL+'/chat/completions',{
  method:'POST',redirect:'error',signal:AbortSignal.timeout(45000),
  headers:{Authorization:'Bearer '+cfg.apiKey,'Content-Type':'application/json'},
  body:JSON.stringify({model:cfg.model,stream:false,messages:[
   {role:'system',content:'Draft a concise software requirement with acceptance criteria in the user language. No tools or actions.'},
   {role:'user',content:brief}]})
 })
 if(!response.ok)throw Error()
 const text=(await response.json()).choices?.[0]?.message?.content
 if(typeof text!=='string'||!text.trim()||text.length>32000||text.includes(cfg.apiKey))throw Error()
 return text
}

export function connections(dir:string,send=fetch){
 const modelPath=join(dir,'model.json'),workflowPath=join(dir,'loopforge.json')
 function status(){
  const m=read<Model>(modelPath),lf=read<Workflow>(workflowPath)
  return {model:m&&{baseURL:m.baseURL,model:m.model,configured:true},
   loopforge:lf&&{origin:lf.origin,name:lf.name,workflowId:lf.workflowId,projectId:lf.projectId,
    sandboxProfileId:lf.sandboxProfileId,configured:true}}
 }
 return async(req:Request)=>{
  if(req.method==='GET')return Response.json(status())
  if(req.method!=='POST'||req.headers.get('content-type')!=='application/json')return new Response(null,{status:415})
  try{
   const input=await req.json()
   switch(input.action){
    case 'model':{
     const baseURL=endpoint(input.baseURL,process.env.UWORK_MODEL_ORIGIN)
     const old=read<Model>(modelPath)
     const apiKey=input.apiKey||(baseURL===old?.baseURL&&old.apiKey)
     if(!valid(apiKey,4096)||!valid(input.model))throw Error()
     save(modelPath,{baseURL,model:input.model,apiKey})
     break
    }
    case 'draft':{
     const config=read<Model>(modelPath)
     if(!config||typeof input.brief!=='string'||!input.brief.trim()||input.brief.length>5000)throw Error()
     return Response.json({draft:await generate(config,input.brief,send)})
    }
    case 'loopforge':{
     const origin=endpoint(input.origin,process.env.UWORK_LOOPFORGE_ORIGIN)
     const {name,workflowId,projectId,sandboxProfileId}=input
     const old=read<Workflow>(workflowPath)
     const password=input.password||(origin===old?.origin&&name===old.name&&old.password)
     if(new URL(origin).origin!==origin||!valid(name)||!valid(password,1024)||![workflowId,projectId,sandboxProfileId].every(id))throw Error()
     const api=loopforgeApi(origin,()=>({name,password}),send)
     const rows=await api('workflows')
     if(!Array.isArray(rows)||rows.filter(w=>w.id===workflowId).length!==1||
       !rows.some(w=>w.id===workflowId&&w.projectId===projectId&&w.sandboxProfileId===sandboxProfileId))throw Error()
     save(workflowPath,{origin,name,password,workflowId,projectId,sandboxProfileId})
     break
    }
    case 'remove-model':rmSync(modelPath,{force:true});break
    case 'remove-loopforge':rmSync(workflowPath,{force:true});break
    default:throw Error()
   }
   return Response.json(status())
  }catch{return Response.json({error:'Invalid settings or upstream unavailable'},{status:400})}
 }
}
