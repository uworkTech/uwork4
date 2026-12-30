import {readFileSync} from 'node:fs'
import {execFileSync} from 'node:child_process'
import {workflowBinding} from './connections'
import {bundledOrigin} from './catalog'
import {hostedSchema} from '../storage/hosted'
import {mysqlStore} from '../storage/mysql-store'
import {dispatch} from '../dispatch/dispatch'
import {giteaRepo} from '../config/gitea.mjs'

export function bindingsFor(dir:string,bindings){
 const select=value=>value?.type==='loopforge'&&value.profile==='saved'?workflowBinding(dir):value
 return Object.fromEntries(Object.entries(bindings).map(([key,b]:[string,any])=>[key,{
  ...b,executor:select(b.executor),
  ...(b.executors?{executors:Object.fromEntries(Object.entries(b.executors).map(([name,value])=>[name,select(value)]))}:{})
 }]))
}

// Use the read-only, stack-scoped token only for the bundled Git endpoint.
// All other repositories retain the normal Git transport and redirect checks.
function bundledRead(repo:string,ref:string){
 const url='http://gitea:3000/'+giteaRepo(repo)+'.git'
 const auth=Buffer.from('uwork:'+readFileSync('/binding/token','utf8').trim()).toString('base64')
 try{
  return execFileSync('/usr/bin/git',['ls-remote','--exit-code','--refs',url,ref],{
   timeout:15000,maxBuffer:8192,encoding:'utf8',stdio:['ignore','pipe','pipe'],
   env:{PATH:'/usr/bin:/bin',GIT_TERMINAL_PROMPT:'0',GIT_CONFIG_NOSYSTEM:'1',GIT_CONFIG_GLOBAL:'/dev/null',
    GIT_CONFIG_COUNT:'2',GIT_CONFIG_KEY_0:'http.followRedirects',GIT_CONFIG_VALUE_0:'false',
    GIT_CONFIG_KEY_1:'http.'+url+'.extraHeader',GIT_CONFIG_VALUE_1:'Authorization: Basic '+auth}
  }).trimEnd()
 }catch{throw Error('Cannot verify Gitea PR')}
}

export async function hostedDispatch(dir:string,bindings,action:string,id:string,version:number,recovery?:string){
 const store=mysqlStore(dir)
 try{
  store.project.exec('PRAGMA foreign_keys=ON')
  hostedSchema(store.project)
  store.load()
  const targets=bindingsFor(dir,bindings)
  for(const config of Object.values(targets) as any[]){
   if(config.provider!=='bundled-gitea')continue
   if(config.remote||config.origin)throw Error('Bundled repository cannot override origin')
   config.provider='gitea'
   config.origin=bundledOrigin()
   config.bundled=true
  }
  const result=await dispatch(store.project,targets,action,id,version,undefined,recovery,store.flush,bundledRead)
  store.flush()
  return result
 }finally{store.project.close()}
}
