import {createHash} from 'node:crypto'
import type {Database} from 'bun:sqlite'

const slug=/^[a-z][a-z0-9-]{1,39}$/
function names(values){
 if(!Array.isArray(values)||values.length>32||
    values.some(s=>typeof s!=='string'||!/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,79}$/.test(s))||
    new Set(values).size!==values.length)throw Error('工具只允许不重复的目录名，每类最多 32 个')
 return values
}

// Tool source stays in Git.
export function agentCatalog(db:Database){
 db.run('CREATE TABLE IF NOT EXISTS agent_versions(key TEXT, version INTEGER, data TEXT NOT NULL, PRIMARY KEY(key,version))')
 const rows=db.query('SELECT data FROM agent_versions ORDER BY key,version DESC')
 const summaries=()=>db.query(`SELECT key,version,json_extract(data,'$.name') AS name,
  json_extract(data,'$.executor') AS executor FROM agent_versions ORDER BY key,version DESC`).all()
 const list=()=>rows.all().map((row:any)=>JSON.parse(row.data))
 function get(ref){
  if(typeof ref!=='string')return null
  const [key,v,...extra]=ref.split('@')
  if(!slug.test(key)||extra.length||!Number.isSafeInteger(+v)||+v<1||String(+v)!==v)return null
  const row=db.query('SELECT data FROM agent_versions WHERE key=? AND version=?').get(key,+v) as any
  return row&&JSON.parse(row.data)
 }
 function save(input){
  const {key,version}=input
  if(typeof key!=='string'||!slug.test(key))throw Error('编号为 2 至 40 位小写字母、数字和短横线，以字母开头')
  const latest=db.query('SELECT version,data FROM agent_versions WHERE key=? ORDER BY version DESC LIMIT 1').get(key) as any
  if(version!==(latest?.version??0))throw Error('编号已使用或版本已更新，请刷新')
  const field=(k,limit,required=true)=>{
   const s=input[k]??''
   if(typeof s!=='string'||s.includes('\0')||s.length>limit||required&&!s.trim())throw Error('请检查字段 '+k)
   return s.trim()
  }
  const executor=field('executor',40)
  if(!slug.test(executor))throw Error('执行器请填写本地配置中的英文短名')
  const tools=field('tools',40,false),skills=names(input.skills??[]),mcp=names(input.mcp??[])
  if((tools||skills.length||mcp.length)&&!/^[0-9a-f]{40}$/.test(tools))throw Error('绑定工具需填写完整的 Git 提交号')
  const definition={key,name:field('name',60),role:field('role',120),prompt:field('prompt',16000),
   executor,model:field('model',120,false),tools,skills,mcp}
  const digest=createHash('sha256').update(JSON.stringify(definition)).digest('hex')
  if(latest&&JSON.parse(latest.data).digest===digest)throw Error('定义与最新版相同')
  const agent={...definition,digest,version:version+1,at:new Date().toISOString()}
  db.run('INSERT INTO agent_versions VALUES(?,?,?)',[key,agent.version,JSON.stringify(agent)])
  return agent
 }
 return {get,list,summaries,save:db.transaction(save)}
}
