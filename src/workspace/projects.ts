import type {Database} from 'bun:sqlite'

export const consoleKey='uwork4-console'
const builtIn={key:consoleKey,name:'uwork4 看板',repo:'example/workbench',target:'v0.1',
 architecture:'项目工作台与工单共用本地存储。',
 features:'按项目跟踪需求、设计版本、执行和验收。',knowledge:'',
 tools:'',version:1}

// Keep project versions immutable. Repository names are metadata only.
// A new record never grants access to the console worker or its credentials.
export function projectCatalog(db:Database,repo=builtIn.repo,legacyNote=''){
 db.run('CREATE TABLE IF NOT EXISTS project_versions(key TEXT NOT NULL, version INTEGER NOT NULL, data TEXT NOT NULL, PRIMARY KEY(key,version))')
 const insert=db.query('INSERT INTO project_versions VALUES(?,?,?)')
 db.run('INSERT OR IGNORE INTO project_versions VALUES(?,?,?)',[consoleKey,1,JSON.stringify({...builtIn,repo,...(repo===builtIn.repo?{}:{knowledge:'uwork4/00-项目总览'})})])
 // Resolve the moved note without rewriting an immutable design record.
 const decode=row=>{
  const data=JSON.parse(row.data)
  // Old designs remain immutable after a hosting project moves to another group.
  if(data.key===consoleKey&&repo!==builtIn.repo)data.repo=repo
  if(legacyNote&&data.key===consoleKey&&data.knowledge===legacyNote)
   data.knowledge='uwork4/00-项目总览'
  return data
 }
 function get(key:string,version?:number){
  const row=version===undefined
   ?db.query('SELECT data FROM project_versions WHERE key=? ORDER BY version DESC LIMIT 1').get(key)
   :db.query('SELECT data FROM project_versions WHERE key=? AND version=?').get(key,version)
  return row&&decode(row)
 }
 const list=()=>db.query('SELECT data FROM project_versions WHERE (key,version) IN (SELECT key,max(version) FROM project_versions GROUP BY key) ORDER BY key').all().map(decode)
 function save(input){
  const {key,version}=input
  if(typeof key!=='string'||!/^[a-z][a-z0-9-]{1,39}$/.test(key))throw Error('项目编号需为 2 至 40 位小写字母、数字和短横线，以字母开头')
  const prev=get(key)
  if((prev?.version??0)!==version)throw Error('编号已使用或版本已更新，请刷新')
  const field=(k:string,limit:number,required=false)=>{
   const value=input[k]??''
   if(typeof value!=='string'||value.length>limit||value.includes('\0')||required&&!value.trim())throw Error('请检查字段 '+k)
   return value.trim()
  }
  const repo=field('repo',120,true)
  if(!/^[a-zA-Z0-9][\w.-]*(\/[a-zA-Z0-9][\w.-]*)+$/.test(repo)||repo.endsWith('.git'))throw Error('请填写仓库路径，如 team/app')
  if(prev&&repo!==prev.repo)throw Error('已登记的仓库不可变更')
  if(!prev&&list().some(p=>p.repo.toLowerCase()===repo.toLowerCase()))throw Error('仓库已登记')
  const tools=field('tools',40)
  if(tools&&!/^[a-f0-9]{40}$/.test(tools))throw Error('请填写工具仓库的完整提交号')
  const next={key,version:version+1,repo,name:field('name',60,true),target:field('target',80,true),
   architecture:field('architecture',2000),features:field('features',2000),knowledge:field('knowledge',240),
   tools,at:new Date().toISOString()}
  insert.run(key,next.version,JSON.stringify(next))
  return next
 }
 function referenced(id:string){
  return !!db.query(`SELECT 1 FROM events e JOIN json_each(e.data,'$.dependencies') d
   WHERE d.value=? AND e.version=(SELECT max(version) FROM events WHERE id=e.id) LIMIT 1`).get(id)
 }
 return {get,list,save,referenced}
}
