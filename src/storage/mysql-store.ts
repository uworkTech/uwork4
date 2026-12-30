import {Database} from 'bun:sqlite'
import {join} from 'node:path'

// MySQL owns all persistent rows. The synchronous query engine used by the
// existing board and feedback code has one in-memory working set per process.
function runBridge(request:object,credentials:string){
  const child=Bun.spawnSync(['/usr/bin/python3','-I',join(import.meta.dir,'mysql_store.py')],{
    stdin:Buffer.from(JSON.stringify(request)),stderr:'pipe',stdout:'pipe',
    env:{CREDENTIALS_DIRECTORY:credentials,PATH:'/usr/bin:/bin',LANG:'C.UTF-8'}
  })
  if(child.exitCode!==0)throw Error('MySQL operation failed: '+child.stderr.toString().slice(-80))
  return JSON.parse(child.stdout.toString())
}
const quote=(s:string)=>{
  if(!/^[a-z_][a-z0-9_]*$/.test(s))throw Error('unknown identifier')
  return '"'+s+'"'
}

export function mysqlStore(credentials:string){
  const mysql=(request:object)=>runBridge(request,credentials)
  const project=new Database(':memory:')
  let revision=0,tail=Promise.resolve()
  const tables=new Map<string,any>()
  const dbs=[project]
  const counters=()=>dbs.map(db=>db.query('SELECT total_changes() n').get().n).join(',')
  function load(){
    const snapshot=mysql({mode:'load'})
    revision=snapshot.revision
    for(const [prefix,db] of [['project_',project]] as const){
      db.exec('PRAGMA foreign_keys=OFF')
      const names=db.query("SELECT name FROM sqlite_master WHERE type='table' ORDER BY name").all()
      for(const {name} of names){
        db.exec('DELETE FROM '+quote(name))
        const id=prefix+name,spec=snapshot.tables[id]
        const fields=spec.columns.slice(1)
        const schema=db.query('PRAGMA table_info('+quote(name)+')').all().map(row=>row.name)
        if(schema.length!==fields.length||fields.some(f=>!schema.includes(f)))throw Error('Schema mismatch: '+id)
        const cols=['rowid',...fields.map(quote)]
        const insert=db.prepare('INSERT INTO '+quote(name)+' ('+cols.join(',')+') VALUES ('+cols.map(()=>'?').join(',')+')')
        for(const row of spec.rows)insert.run(...row)
        const select=db.prepare('SELECT '+cols.join(',')+' FROM '+quote(name)+' ORDER BY rowid')
        if(JSON.stringify(select.values())!==JSON.stringify(spec.rows))throw Error('Inconsistent reload: '+id)
        tables.set(id,{columns:spec.columns,select,rows:spec.rows})
      }
      db.exec('PRAGMA foreign_keys=ON')
      if(db.query('PRAGMA foreign_key_check').all().length)throw Error('Inconsistent references')
    }
    if(tables.size!==Object.keys(snapshot.tables).length)throw Error('Unknown tables')
  }
  function flush(){
    const changes={},updated=new Map()
    for(const [id,t] of tables){
      const rows=t.select.values()
      const old=new Map(t.rows.map(row=>[row[0],JSON.stringify(row)]))
      const added=rows.filter(row=>{
        if(old.get(row[0])!==JSON.stringify(row))return true
        old.delete(row[0])
        return false
      })
      if(added.length||old.size){
        changes[id]={columns:t.columns,removed:[...old.keys()],added}
        updated.set(t,rows)
      }
    }
    if(updated.size){
      revision=mysql({mode:'commit',revision,changes})
      for(const [t,rows] of updated)t.rows=rows
    }
  }
  function serve(handle:()=>Promise<Response>){
    const task=tail.then(async()=>{
      const before=counters()
      try{
        const result=await handle()
        if(counters()!==before)flush()
        return result
      }catch(err){
        // Never answer a later request from an uncommitted or stale working set.
        if(counters()!==before){
          console.error('Reloading inbox from MySQL after failed update')
          process.exit(1)
        }
        throw err
      }
    })
    tail=task.then(()=>{},()=>{})
    return task
  }
  function refresh(){
    if(mysql({mode:'revision'})!==revision)load()
  }
  return {project,load,serve,flush,refresh}
}

export function initializeStore(credentials:string,folder:string){
  return runBridge({mode:'initialize',folder},credentials)
}
