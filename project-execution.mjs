import fs from 'node:fs'
import {createHash} from 'node:crypto'

// Read by both services at startup. Project metadata and job payloads cannot grant access.
export const isConsole=target=>target.delivery==='console'
const templates={
 'node-test':{source:/\.m?js$/,test:/\.test\.m?js$/,command:['node','--test'],prefix:'project-node-v1-'},
 'python-test':{source:/\.py$/,test:/(^|\/)test_[\w-]+\.py$/,command:['python3','-B','-m','unittest'],prefix:'project-python-v1-'},
 'react-test':{source:/\.[jt]sx?$/,test:/\.test\.[jt]sx?$/,command:['vitest','run','--environment','node'],prefix:'project-react-v1-'}
}
export function projectTemplate(workflow){
 if(!Object.hasOwn(templates,workflow))throw Error('项目测试模板无效')
 return templates[workflow]
}
function allowedPath(path){
 return typeof path==='string'&&!/[\r\n]/.test(path)&&path.length<=180&&
  /^(?:[a-zA-Z0-9_][\w-]{0,47}\/){0,7}[a-zA-Z0-9_][\w-]{0,48}(?:\.test)?\.[a-z]+$/.test(path)&&
  !path.split('/').some(part=>['node_modules','__pycache__'].includes(part.toLowerCase()))
}
export function executionTargets(entries,site){
 if(!Array.isArray(entries))throw Error('项目执行配置应为列表')
 const {repo,branch,ci,projectId,credential}=site.oneDev
 const consoleTarget={key:'uwork4-console',repo,oneDev:projectId,branch,ci,credential,
  workflow:'console-ui',delivery:'console',fingerprint:site.fingerprint}
 const targets=new Map([[consoleTarget.key,consoleTarget]])
 const slug=s=>typeof s==='string'&&/^[a-z0-9][a-z0-9-]{0,62}$/.test(s)
 for(const entry of entries){
  const {key,repo,oneDev,branch,ci,lf,sandbox,profile,workflow,files,test,delivery}=entry||{}
  const template=projectTemplate(workflow)
  const file=path=>allowedPath(path)&&template.source.test(path)&&!template.test.test(path)
  if(!slug(key)||key.length>40||typeof repo!=='string'||!/^([\w-]+\/)+[\w-]+$/.test(repo)||
    !Number.isSafeInteger(oneDev)||oneDev<=0||typeof branch!=='string'||branch.length>160||!branch.split('/').every(slug)||![ci,lf,sandbox,profile].every(slug)||
    [site.loopforge.project,site.loopforge.agyProject].includes(lf)||delivery!=='pr-only'||
    !Array.isArray(files)||!files.length||files.length>12||!files.every(file)||
    new Set(files.map(f=>f.toLowerCase())).size!==files.length||
    !allowedPath(test)||!template.test.test(test)||files.some(f=>f.toLowerCase()===test.toLowerCase())||
    Object.keys(entry).length!==12)throw Error('项目执行配置无效')
  for(const t of targets.values())if(t.key===key||t.oneDev===oneDev||t.repo.toLowerCase()===repo.toLowerCase()||
   t.sandbox===sandbox||t.lf===lf)throw Error('重复的项目执行绑定')
  const target={key,repo,oneDev,branch,ci,lf,sandbox,profile,workflow,files,test,delivery}
  const projectCredential=credential+'-'+key
  if(projectCredential===site.loopforge.credential)throw Error('项目凭据名称冲突')
  const fingerprint=createHash('sha256').update(site.fingerprint).update(JSON.stringify(target)).digest('hex')
  targets.set(key,{...target,credential:projectCredential,fingerprint})
 }
 return targets
}
export function loadTargets(site,path=process.env.UWORK_EXECUTION_FILE){
 return executionTargets(path?JSON.parse(fs.readFileSync(path,'utf8')):[],site)
}
export function boundTarget(targets,spec){
 const target=targets.get(spec?.key)
 if(target&&target.repo===spec.repo)return target
}
export function jobTarget(targets,t){
 const target=targets.get(t.projectKey)
 if(!target||target.fingerprint!==t.job?.binding||target.repo!==t.repo||
    !isConsole(target)&&(!Number.isSafeInteger(t.projectVersion)||t.projectVersion<1||t.job?.mode!=='project'))
  throw Error('执行绑定缺失或已变化，停止派发')
 return target
}
