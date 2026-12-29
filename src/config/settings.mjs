import {readFileSync} from 'node:fs'
import {homedir} from 'node:os'
import {join,isAbsolute} from 'node:path'

export const dataDirectory=()=>process.env.UWORK_DATA||join(homedir(),'.uwork4')

// Private site settings. Do not serialize this object into the page or task JSON.
export function settings(dir=dataDirectory()){
 let cfg
 try{cfg=JSON.parse(readFileSync(join(dir,'workbench.json'),'utf8'))}
 catch(err){
  if(err.code==='ENOENT')return {}
  throw Error('无法读取 workbench.json，请检查权限与 JSON 格式')
 }
 if(!cfg||typeof cfg!=='object'||Array.isArray(cfg))throw Error('workbench.json 需要配置对象')
 for(const key of ['knowledgeDir','backlog','dispatchFile']){
  if(key in cfg&&(typeof cfg[key]!=='string'||!isAbsolute(cfg[key])||cfg[key].includes('\0')))
   throw Error(key+' 需要绝对路径')
 }
 if('vaultName' in cfg&&(typeof cfg.vaultName!=='string'||!cfg.vaultName.trim()||cfg.vaultName.length>120))
  throw Error('请检查 vaultName')
 return cfg
}

export function dashboardSettings(env,cfg){
 const vault=env.UWORK_VAULT||cfg.knowledgeDir
 const backlog=env.UWORK_BACKLOG||cfg.backlog
 if(!vault||!backlog)throw Error('工程快照需要配置 UWORK_VAULT 与 UWORK_BACKLOG，单机工作台请运行 bun local.ts')
 const codeHost=env.UWORK_CODE_HOST||cfg.codeHost||''
 if(codeHost){
  const u=new URL(codeHost)
  if(!['http:','https:'].includes(u.protocol)||u.origin!==codeHost)throw Error('代码托管须使用站点根地址')
 }
 return {vault,backlog,codeHost,vaultName:env.UWORK_VAULT_NAME||cfg.vaultName}
}
