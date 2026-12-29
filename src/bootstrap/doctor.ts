import { Database } from 'bun:sqlite'
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { settings } from '../config/settings.mjs'
import { giteaDirectory } from '../config/gitea.mjs'
import { forge } from '../integrations/forge.mjs'
import { stdioExecutor } from '../integrations/stdio.mjs'
import { loopforge } from '../integrations/loopforge.mjs'
import { checkTools } from '../dispatch/tools'
import { localFile } from './init'
import { readiness } from './status'

export function doctor(dir:string) {
  const checks: {name:string;state:string;fix?:string}[]=[]
  const add=(name:string, state:'ok'|'todo'|'fail', fix?:string)=>checks.push({name,state,...(state==='ok'?{}:{fix})})
  const agents=['codex','claude','agy','opencode','gemini','pi','amp'].filter(name=>Bun.which(name))
  const result=()=>({ok:checks.every(c=>c.state!=='fail'),
    ready:checks.some(c=>c.name.endsWith(' / first order')) && checks.every(c=>c.state!=='fail'), agents, checks})
  add('Bun '+Bun.version,'ok')
  add('Git', Bun.which('git')?'ok':'fail','Install Git and check PATH.')
  const file=localFile(dir)
  if (!existsSync(file)) {
    add('Workspace','fail','Run uwork4 setup.')
    return result()
  }
  let db:Database | undefined
  try {
    db=new Database(file,{readonly:true})
    if (db.query('PRAGMA quick_check(1)').values()[0][0]!=='ok') throw Error()
    db.query('SELECT id FROM tickets LIMIT 1').get()
    add('Workspace','ok')
    const {projects}=readiness(db)
    if (!projects.length) add('Project','todo','Run uwork4 init --path <checkout>.')
    let bindings={}
    try {
      const cfg=settings(dir)
      if(cfg.gitea!==undefined)add('Gitea / '+giteaDirectory(cfg.gitea).length+' repositories (config)','ok')
      const path=cfg.dispatchFile || join(dir,'dispatch.json')
      if (cfg.dispatchFile || existsSync(path)) {
        bindings=JSON.parse(readFileSync(path,'utf8'))
        if (!bindings || Array.isArray(bindings) || typeof bindings!=='object') throw Error()
      }
    } catch { add('Configuration','fail','Check workbench.json and dispatch.json.'); return result() }
    for (const project of projects) {
      const {key,agent,ready}=project
      add(key+' / first order',ready?'ok':'fail','Review the first order and its project binding.')
      const location=db.query('SELECT root FROM bootstrap_projects WHERE key=?').get(key) as {root:string}
      add(key+' / checkout',existsSync(join(location.root,'.git'))?'ok':'fail','Restore the registered Git checkout.')
      const config=bindings[key]
      if (!config) {
        add(key+' / executor','todo','Manual handoff available. Configure dispatch.json for CLI execution.')
        continue
      }
      try {
        const design=db.query('SELECT data FROM project_versions WHERE key=? ORDER BY version DESC LIMIT 1').get(key) as {data:string}
        if (config.repo!==JSON.parse(design.data).repo) throw Error()
        forge(config)
        let selected=config.executor
        if (agent) {
          const [name,version]=agent.split('@')
          const row=db.query('SELECT data FROM agent_versions WHERE key=? AND version=?').get(name,Number(version)) as {data:string}
          const definition=JSON.parse(row.data)
          checkTools(definition,config.toolsDir)
          selected=config.executors?.[definition.executor]
        }
        if (selected?.type==='loopforge') loopforge(selected)
        else {
          if (selected?.type && selected.type!=='stdio') throw Error()
          stdioExecutor(selected)
          if (!Bun.which(selected.command) || !existsSync(selected.cwd)) throw Error()
        }
        add(key+' / executor config','ok')
      } catch { add(key+' / executor config','fail','Check repo, executor alias, working directory and tool revision. No executor was started.') }
    }
  } catch { add('Database','fail','Check workspace integrity and permissions. Do not overwrite existing data.') }
  finally { db?.close() }
  return result()
}
