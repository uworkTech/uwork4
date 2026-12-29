import {execFileSync} from 'node:child_process'
import {isAbsolute} from 'node:path'

const formats={
 github:{path:'pull',ref:'pull'},
 gitlab:{path:'-/merge_requests',ref:'merge-requests'},
 onedev:{path:'~pulls',ref:'pulls'}
}

// Only the locally configured host and repository are used to construct Git requests.
export function forge(binding){
 const {provider,origin,repo,remote}=binding
 if(typeof provider!=='string'||!Object.hasOwn(formats,provider))throw Error('未知代码托管平台')
 const web=new URL(origin)
 if(web.origin!==origin||web.protocol!=='https:'&&!(provider==='onedev'&&web.protocol==='http:'))
  throw Error('请配置托管站点根地址')
 if(typeof repo!=='string'||repo.length>120||!/^([\w-][\w.-]*\/)+[\w-][\w.-]*$/.test(repo)||
    repo.endsWith('.git')||provider==='github'&&repo.split('/').length!==2)
  throw Error('仓库路径无效')
 const git=new URL(remote||origin+'/'+repo+'.git')
 if(!['ssh:','https:'].includes(git.protocol)||git.hostname!==web.hostname||
    git.pathname.replace(/\.git$/,'')!=='/'+repo||git.password||git.search||git.hash||
    (git.username&&git.protocol!=='ssh:'))throw Error('Git 地址与项目不一致，请使用同站点 SSH 或 HTTPS')
 function review(number){
  if(!Number.isSafeInteger(number)||number<1)throw Error('请求编号无效')
  const format=formats[provider]
  return {provider,number,delivery:origin+'/'+repo+'/'+format.path+'/'+number,
   ref:'refs/'+format.ref+'/'+number+'/head'}
 }
 function verify(number,head,read=readHead){
  const item=review(number)
  if(typeof head!=='string'||!/^[a-f0-9]{40}$/.test(head))throw Error('需要完整提交号')
  if(read(git.href,item.ref)!==head+'\t'+item.ref)throw Error('远端提交不匹配，未登记交付')
  return {...item,head,checkedAt:new Date().toISOString()}
 }
 return {review,verify}
}

function readHead(remote,ref){
 try{
  return execFileSync('git',['ls-remote','--exit-code','--refs',remote,ref],{
   timeout:30000,maxBuffer:8192,encoding:'utf8',stdio:['ignore','pipe','pipe'],
   env:{...process.env,GIT_TERMINAL_PROMPT:'0',GIT_ALLOW_PROTOCOL:'ssh:https'}
  }).trimEnd()
 }catch{throw Error('无法回读 Git 引用，请检查仓库权限及请求编号')}
}

// A local operator selects an absolute executable and fixed arguments. Task text travels only via stdin.
export function stdioExecutor(config){
 const {command,args=[],cwd,timeoutMs=300000}=config||{}
 if(typeof command!=='string'||!isAbsolute(command)||!Array.isArray(args)||!args.every(a=>typeof a==='string')||
    typeof cwd!=='string'||!isAbsolute(cwd)||!Number.isSafeInteger(timeoutMs)||timeoutMs<1||timeoutMs>3600000)
  throw Error('执行器配置无效')
 return task=>{
  let output
  try{
   output=execFileSync(command,args,{cwd,input:JSON.stringify(task)+'\n',timeout:timeoutMs,
    killSignal:'SIGKILL',maxBuffer:32768,encoding:'utf8',stdio:['pipe','pipe','ignore'],
    env:{PATH:process.env.PATH,HOME:process.env.HOME,LANG:process.env.LANG,TMPDIR:process.env.TMPDIR}})
  }catch{throw Error('执行器失败、超时或输出超过 32 KiB，请核对外部运行')}
  if(Buffer.byteLength(output)>32768)throw Error('执行器输出超过 32 KiB')
  try{return JSON.parse(output)}catch{throw Error('执行器未返回单个 JSON 对象')}
 }
}
