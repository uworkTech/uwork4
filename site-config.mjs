import {readFileSync} from 'node:fs'
import {isAbsolute} from 'node:path'
import {isIPv4} from 'node:net'
import {createHash} from 'node:crypto'

// Only service administrators choose endpoints. No configuration is loaded on import.
function fields(obj,names){
 if(!obj||typeof obj!=='object'||Array.isArray(obj)||Object.keys(obj).length!==names.length||
    names.some(name=>!Object.hasOwn(obj,name)))throw Error('站点配置字段不匹配')
 return Object.fromEntries(names.map(name=>[name,obj[name]]))
}
const slug=s=>typeof s==='string'&&/^[a-z0-9][a-z0-9-]{0,62}$/.test(s)
function origin(value){
 let url
 try{url=new URL(value)}catch{return false}
 return url.origin===value&&['http:','https:'].includes(url.protocol)
}

export function parseSite(config){
 fields(config,['inbox','oneDev','loopforge'])
 const inbox=fields(config.inbox,['origin','worker','publisher'])
 const oneDev=fields(config.oneDev,['origin','credential','repo','projectId','branch','ci'])
 const loopforge=fields(config.loopforge,['origin','credential','project','agyProject','agyRunner'])
 if(![inbox,oneDev,loopforge].every(c=>origin(c.origin)))throw Error('请配置服务根地址，不含路径、凭据或查询参数')
 if(!isIPv4(inbox.worker)||!isIPv4(inbox.publisher)||inbox.worker===inbox.publisher)
  throw Error('执行器与发布端需要不同的 IPv4 地址')
 if(!slug(oneDev.credential)||!slug(loopforge.credential)||oneDev.credential===loopforge.credential)
  throw Error('需要独立的凭据名称')
 if(typeof oneDev.repo!=='string'||!/^([\w-]+\/)+[\w-]+$/.test(oneDev.repo)||oneDev.repo.length>120||
    !Number.isSafeInteger(oneDev.projectId)||oneDev.projectId<1||!slug(oneDev.ci)||
    typeof oneDev.branch!=='string'||oneDev.branch.length>160||!oneDev.branch.split('/').every(slug))
  throw Error('看板仓库绑定无效')
 if(![loopforge.project,loopforge.agyProject,loopforge.agyRunner].every(slug)||loopforge.project===loopforge.agyProject)
  throw Error('LoopForge 项目或执行机绑定无效')
 const fingerprint=createHash('sha256').update(JSON.stringify({inbox,oneDev,loopforge})).digest('hex')
 return Object.freeze({inbox:Object.freeze(inbox),oneDev:Object.freeze(oneDev),loopforge:Object.freeze(loopforge),fingerprint})
}

export function loadSite(path=process.env.UWORK_SITE_FILE){
 if(!path||!isAbsolute(path))throw Error('集成服务需要 UWORK_SITE_FILE 绝对路径')
 let config
 try{config=JSON.parse(readFileSync(path,'utf8'))}
 catch{throw Error('无法读取站点配置，请检查权限与 JSON 格式')}
 return parseSite(config)
}
