import { Database } from 'bun:sqlite'
import { existsSync, mkdirSync } from 'node:fs'
import { isAbsolute, join } from 'node:path'
import { agentCatalog } from '../workspace/agents'
import { projectCatalog } from '../workspace/projects'
import { topologyStore } from '../workspace/topology.mjs'
import { tickets } from '../board/tickets'
import { boardEvents } from '../board/events'
import { createBoard } from '../board'
import { readiness, registrations } from './status'
import type { inspectProject } from './inspect'
import { guardWorkspace } from '../config/activity'

type Profile = ReturnType<typeof inspectProject>
export type Options = {agent?: string; model?: string; tools?: string; skill?: string[]; mcp?: string[]}

export function localFile(dir:string) {
  if (!isAbsolute(dir) || ['inbox.db','projects.sqlite','agents.sqlite'].some(file => existsSync(join(dir,file)))) {
    throw Error('Use an absolute, separate local workspace. Site databases are not supported.')
  }
  return join(dir,'workbench.sqlite')
}

export function draftNote(p: Profile) {
  const names=new Map(p.graph.nodes.map(node=>[node.id,node.name]))
  const imports=p.graph.edges.map(edge=>names.get(edge.from)+' → '+names.get(edge.to))
  const lines = [
    '# '+p.project.key+' · Draft / 待核实',
    'Repository: '+p.project.repo, 'Revision: '+p.head,
    'Stack: '+p.stack.join(', '), 'Modules: '+p.modules.join(', '),
    'Local JS/TS imports ('+p.coverage.parsed+'/'+p.coverage.total+' files): '+(imports.join(', ') || 'none detected'),
    'Manifests: '+p.manifests.join(', '), 'Dependencies: '+p.dependencies.join(', '),
    'Script names / runtime: '+p.commands.join(', '),
    'Deployment hint: '+(p.deployment || 'unknown'),
    'Review responsibilities, connections and deployment before using this draft.'
  ]
  return lines.join('\n\n')
}

function register(db:Database, profile:Profile, options:Options) {
  const {root,head,project,graph} = profile
  const {key,repo} = project
  const catalog = projectCatalog(db)
  const agents = agentCatalog(db)
  const store = tickets(db,catalog)
  const events = boardEvents(db,store,catalog,'')
  const topology = topologyStore(db,catalog)
  db.run(`CREATE TABLE IF NOT EXISTS bootstrap_projects(
    key TEXT PRIMARY KEY, root TEXT UNIQUE NOT NULL, head TEXT NOT NULL, draft TEXT NOT NULL,
    ticket TEXT UNIQUE NOT NULL, agent TEXT, options TEXT NOT NULL)`)
  const prior = db.query('SELECT * FROM bootstrap_projects WHERE key=? OR root=?').get(key,root) as any
  const fingerprint = JSON.stringify(options)
  if (prior) {
    if (prior.key !== key || prior.root !== root || catalog.get(key)?.repo !== repo) throw Error('Project key, repository or checkout conflict; nothing was replaced.')
    if (prior.options !== fingerprint) throw Error('Agent options differ. Edit the existing binding in the workbench.')
    return {created:false, key, ticket:prior.ticket, head:prior.head, changed:prior.head !== head}
  }
  if (catalog.get(key) || catalog.list().some(p => p.repo.toLowerCase()===repo.toLowerCase())) {
    throw Error('Project already exists outside Bootstrap. No existing project was changed.')
  }
  const {agent,model,tools,skill,mcp} = options
  if (!agent && (model || tools || skill || mcp)) throw Error('Choose --agent before setting a model or tools.')
  const design = catalog.save({...project,tools})
  topology({action:'saveTopology', key, version:0, graph})
  let agentRef:string|undefined
  if (agent) {
    const definition = agents.save({key,name:key+' · '+agent,version:0,executor:agent,model,tools,
      skills:skill,mcp,role:'Project reviewer',prompt:'Check each acceptance criterion against the repository. Report missing evidence. Do not deploy.'})
    agentRef=key+'@'+definition.version
  }
  const ticket = store.create({
    clientMessageId:key, title:'Bootstrap · '+key,
    message:'Verify the project draft against '+repo+' at '+head+'. Check the architecture and document one reproducible test.',
    context:{extra:{projectKey:key,projectVersion:design.version}}
  },'bootstrap')
  const note='Confirm project and revision, review the draft, and show a reproducible test result. / 核对仓库与设计草稿，给出可复现的测试结果。'
  const state={...events.current(ticket.id),agentRef,version:1,stage:'已排期',priority:'P1',milestone:'M0',
    note,dependencies:[],by:'看板',at:new Date().toISOString()}
  events.writeEvent(ticket.id,state,'已排期 · P1 · M0\n'+note)
  db.run('INSERT INTO bootstrap_projects VALUES (?,?,?,?,?,?,?)',[key,root,head,draftNote(profile),ticket.id,agentRef??null,fingerprint])
  return {created:true,key,ticket:ticket.id,head,changed:false}
}

export async function initialize(dir:string, profile?:Profile, options:Options={}) {
  const file=localFile(dir)
  mkdirSync(dir,{recursive:true,mode:0o700})
  const release=guardWorkspace(dir)
  let db:Database | undefined
  try {
    db=new Database(file,{create:true})
    db.exec('PRAGMA foreign_keys=ON; PRAGMA busy_timeout=3000')
    const handle=createBoard(db,{agents:agentCatalog(db)})
    if (!profile) return {workspace:true, projects:registrations(db).length}
    const result=db.transaction(()=>register(db!,profile,options)).immediate()
    const {ticket,key}=result
    const state=readiness(db).projects.find(p=>p.ticket===ticket)
    if (!state?.ready) throw Error('Check the first order and its project binding in the workbench.')
    if (!['已排期','开发中'].includes(state.stage)) return {...result,stage:state.stage,exported:false}
    const response=await handle(new Request('http://localhost/board',{method:'POST',
      headers:{'content-type':'application/json'},body:JSON.stringify({action:'exportTask',id:ticket,version:state.version})}))
    const task=await response.json()
    if (!response.ok || task.schema!=='uwork4.task.v1' || task.design?.key!==key || task.id!==ticket) throw Error('First order could not be exported. Check it in the workbench.')
    return {...result,stage:state.stage,version:task.version,agent:state.agent,exported:true,ref:task.ref}
  } finally { db?.close(); release() }
}
