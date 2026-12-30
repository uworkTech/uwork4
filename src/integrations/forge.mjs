import {execFileSync} from 'node:child_process'
import {giteaRoot,giteaRepo} from '../config/gitea.mjs'

const formats={
 github:{path:'pull',ref:'pull'},
 gitea:{path:'pulls',ref:'pull'},
 gitlab:{path:'-/merge_requests',ref:'merge-requests'},
 onedev:{path:'~pulls',ref:'pulls'}
}

// Only the locally configured host and repository are used to construct Git requests.
export function forge(binding,bundledRead){
 const {provider,origin,repo,remote}=binding
 if(typeof provider!=='string'||!Object.hasOwn(formats,provider))throw Error('未知代码托管平台')
 const gitea=provider==='gitea'
 const bundled=gitea&&binding.bundled===true&&bundledRead&&/^http:\/\/localhost:\d+$/.test(origin)&&!remote
 const web=bundled?new URL(origin):gitea?giteaRoot(origin):new URL(origin)
 if(gitea)giteaRepo(repo)
 if(!gitea&&(web.origin!==origin||web.protocol!=='https:'&&!(provider==='onedev'&&web.protocol==='http:')))
  throw Error('请配置托管站点根地址')
 if(typeof repo!=='string'||repo.length>120||!/^([\w-][\w.-]*\/)+[\w-][\w.-]*$/.test(repo)||
    repo.endsWith('.git')||provider==='github'&&repo.split('/').length!==2)
  throw Error('仓库路径无效')
 const git=new URL(remote||origin+'/'+repo+'.git')
 const prefix=gitea&&git.protocol==='https:'?web.pathname.replace(/\/$/,''):''
 if(!bundled&&!['ssh:','https:'].includes(git.protocol)||git.hostname!==web.hostname||
    (gitea&&git.protocol==='https:'&&git.origin!==web.origin)||
    git.pathname.replace(/\.git$/,'')!==prefix+'/'+repo||git.password||git.search||git.hash||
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
  if((bundled?bundledRead(repo,item.ref):read(git.href,item.ref))!==head+'\t'+item.ref)throw Error('远端提交不匹配，未登记交付')
  return {...item,head,checkedAt:new Date().toISOString()}
 }
 function inspect(number,read=readHead){
  const item=number===undefined?{provider,delivery:origin+'/'+repo,ref:'HEAD'}:review(number)
  const raw=read(git.href,item.ref)
  // A reachable empty repository or an unset default branch has no HEAD.
  if(number===undefined&&raw==='')return {...item,head:null}
  const head=raw.slice(0,40)
  if(!/^[a-f0-9]{40}$/.test(head)||raw!==head+'\t'+item.ref)throw Error('远端提交不匹配')
  return {...item,head}
 }
 return {review,verify,inspect}
}

function readHead(remote,ref){
 try{
  return execFileSync('git',['-c','http.followRedirects=false','ls-remote',...(ref==='HEAD'?[]:['--exit-code','--refs']),remote,ref],{
   timeout:30000,maxBuffer:8192,encoding:'utf8',stdio:['ignore','pipe','pipe'],
   env:{...process.env,GIT_TERMINAL_PROMPT:'0',GIT_ALLOW_PROTOCOL:'ssh:https'}
  }).trimEnd()
 }catch{throw Error('无法回读 Git 引用，请检查仓库权限及请求编号')}
}
