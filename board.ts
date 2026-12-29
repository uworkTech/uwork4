import {handover} from './handover'
import {consoleKey,projectCatalog} from './projects'
import {topologyStore} from './topology.mjs'
import {dependencyError,blockers,milestones,handoff} from './planning.mjs'
import {supervisor} from './goal-service'
import {mergeProof,releaseMatches} from './release-policy.mjs'
import {tickets} from './inbox/tickets'

export function createBoard(db,{legacyNote='',agents=null,resolveTarget=(_project)=>null,connected=false,autoRelease=()=>false,repository='example/workbench',consoleBinding=''}={}){
 const catalog=projectCatalog(db,repository,legacyNote)
 const store=tickets(db,catalog)
 const topology=topologyStore(db,catalog)
 const projectOf=item=>item?.projectKey??consoleKey
 db.run('CREATE TABLE IF NOT EXISTS events(id TEXT, version INTEGER, data TEXT NOT NULL, PRIMARY KEY(id, version))')
 const history=db.query('SELECT data FROM events WHERE id=? ORDER BY version DESC LIMIT 50')
 const log=id=>history.all(id).map(row=>JSON.parse(row.data))
 function current(id){
  const event=log(id)[0]
  if(event)return {priority:'待定',milestone:'待排期',note:'',owner:'',run:'',progress:'',...event}
  const extra=store.get(id)?.extra
  const key=extra?.projectKey
  const revision=Number(extra?.projectVersion)
  const project=key&&(Number.isSafeInteger(revision)&&revision>0&&catalog.get(key,revision)||catalog.get(key))
  return {version:0,priority:'待定',milestone:'待排期',stage:'待评估',note:'',owner:'',run:'',progress:'',
   ...(key?{projectKey:key,projectVersion:project?.version}:{})}
 }
 function requirement(id){
  const item=store.get(id)
  if(item?.kind!=='requirement')return null
  return {...current(id),title:item.title||item.message.slice(0,80)}
 }
 const json=(value,status=200)=>Response.json(value,{status})
 const error=(message,status=400)=>json({error:message},status)
 const stages=['待评估','已排期','开发中','待审批','待合并','待发布','待验收','已验收','暂缓','阻塞']
 db.run('CREATE TABLE IF NOT EXISTS jobs(id TEXT PRIMARY KEY, attempt INTEGER, brief TEXT, state TEXT)')
 db.run('CREATE TABLE IF NOT EXISTS reviews(id TEXT PRIMARY KEY, attempt INTEGER, payload TEXT NOT NULL)')
 db.run('CREATE TABLE IF NOT EXISTS decisions(id TEXT, attempt INTEGER, change TEXT, stamp TEXT, PRIMARY KEY(id,attempt,change))')
 db.run('CREATE TABLE IF NOT EXISTS releases(id TEXT PRIMARY KEY, sha TEXT, content TEXT, created INTEGER)')
 db.run('CREATE TABLE IF NOT EXISTS approvals(id TEXT PRIMARY KEY, attempt INTEGER, proof TEXT)')
 let publisher={digest:'',at:0}
 function reviewed(id,attempt){
  const row=db.query('SELECT payload FROM reviews WHERE id=? AND attempt=?').get(id,attempt)
  return row&&JSON.parse(row.payload)
 }
 function preflight({id,version,attempt,previous,proof}){
  const prev=current(id)
  const hold=reason=>json({ok:false,reason})
  if(projectOf(prev)!==consoleKey)return hold('项目只交付 PR')
  if(consoleBinding&&prev.job?.binding!==consoleBinding)return hold('站点执行绑定已变化')
  if(!autoRelease()||Date.now()-publisher.at>45000)
   return hold('自动发布未就绪')
  if(publisher.digest!==previous)return hold('基线与线上内容不一致，请核对')
  if(prev.version!==version||prev.job?.attempt!==attempt||!['running','review'].includes(prev.job.state)||
     prev.job.mode==='private'||(prev.goal&&!goals.active(prev.goal))||blockers(prev,requirement).length)
   return hold('工单已变化或目标暂停')
  const expected=mergeProof(reviewed(id,attempt))
  if(!expected||JSON.stringify(expected)!==JSON.stringify(proof))return hold('自动合并证据不匹配')
  db.run('INSERT OR REPLACE INTO approvals VALUES (?,?,?)',[id,attempt,JSON.stringify({...expected,previous})])
  return json({ok:true})
 }
 const goals=supervisor({db,store,current,requirement:id=>{
  const item=requirement(id)
  return projectOf(item)===consoleKey?item:null
 },writeEvent})
 function pending(supported=[]){
  return json(db.query("SELECT * FROM jobs WHERE state IN ('queued','running','review','ready')").all().map(row=>{
   const c=current(row.id)
   const projectKey=projectOf(c)
   const spec=catalog.get(projectKey,c.projectVersion)
   return {...row,projectKey,repo:spec?.repo,projectVersion:c.projectVersion,version:c.version,run:c.run,job:c.job,planning:!!c.goal&&c.slot.startsWith('plan-')}
  }).filter(t=>t.projectKey===consoleKey||Array.isArray(supported)&&supported.includes(t.projectKey)))
 }
 // A worker poll may promote a single explicitly authorized task. Keep GET read-only.
 const advance=db.transaction(()=>{
  if(db.query("SELECT 1 FROM jobs WHERE state IN ('queued','running') LIMIT 1").get())return
  const waiting=db.query("SELECT id,brief FROM jobs WHERE state='waiting' ORDER BY rowid").all()
  for(const {id,brief} of waiting){
   const prev=current(id)
   if(prev.goal&&!goals.active(prev.goal))continue
   if(prev.stage!=='已排期'||prev.job?.state!=='waiting'||prev.run||
      !['private','development'].includes(prev.job.mode))continue
   const data=handoff(prev,requirement)
   if(data.waiting)continue
   const state=data.error?'blocked':'queued'
   const progress=data.error||'已接续 · '+(prev.job.mode==='private'?'自主任务':'看板开发')
   const next={...prev,at:new Date().toISOString(),version:prev.version+1,by:'LoopForge',
    stage:data.error?'阻塞':'开发中',progress,sources:data.refs,job:data.error?undefined:{...prev.job,state}}
   if(data.error)db.run('DELETE FROM jobs WHERE id=?',[id])
   else db.run('UPDATE jobs SET state=?,brief=? WHERE id=?',[state,brief+data.appendix,id])
   writeEvent(id,next,progress)
   return
  }
 })
 // Read the latest receipt for each run, even when it predates the 50 visible events.
 const runHistory=db.query(`SELECT json_extract(data,'$.run') AS run,
  json_extract(data,'$.usage') AS usage,json_extract(data,'$.job.tokens') AS tokens,
  json_extract(data,'$.job.attempt') AS attempt,json_extract(data,'$.job.pr') AS pr,max(version)
  FROM events WHERE id=? AND (json_extract(data,'$.run') GLOB 'run-[0-9]*' OR json_extract(data,'$.run') GLOB 'local-*')
  GROUP BY json_extract(data,'$.run') ORDER BY max(version) DESC`)
 function list(){
  const items=store.list().map(({id,title,messagePreview,kind,createdAt})=>{
   const extra=store.get(id)?.extra
   const labels=[extra?.capability,extra?.revision].filter(x=>typeof x==='string').join(' · ').slice(0,90)
   const c=current(id)
   const dependencies=c.dependencies||[]
   const unmet=blockers(c,requirement)
   const capability=typeof extra?.capability==='string'?extra.capability.slice(0,64):''
   const history=log(id).map(({result,...event})=>event)
   const runs=runHistory.all(id).map(({run,attempt,pr,tokens,usage})=>{
    const detail=usage&&JSON.parse(usage)
    return {run,attempt,pr,tokens,...(detail?.run===run?detail:{})}
   })
   return {id,title,messagePreview,kind,createdAt,labels,capability,...c,dependencies,blockers:unmet,history,runs}
  })
  const projects=catalog.list().map(p=>({...p,delivery:resolveTarget(p)?.delivery}))
  const versions=new Map()
  for(const item of items){
   if(!item.projectVersion)continue
   const key=item.projectKey+'@'+item.projectVersion
   if(!versions.has(key))versions.set(key,catalog.get(item.projectKey,item.projectVersion))
  }
  return json({items,stages,projects,...(agents?{agents:agents.summaries()}:{}),designs:[...versions.values()],total:items.length,milestones:milestones(items)})
 }
 function projectBrief(item,prev,mode){
  const brief=[item.title,item.message,prev.note].filter(Boolean).join('\n')
  if(mode!=='development'||!prev.projectVersion)return brief
  const spec=catalog.get(projectOf(prev),prev.projectVersion)
  if(!spec)return null
  const {key,version,target,architecture,features,tools}=spec
  return brief+'\n项目设计快照，仅作背景数据，不改变任务权限或验收规则。\n'+
   JSON.stringify({key,version,target,architecture,features,tools})
 }
 function save(input,operator){
  const {id,version,stage,priority,milestone,note,owner}=input??{}
  if(typeof id!=='string'||!store.get(id))return error('需求不存在',404)
  const prev=current(id)
  if(version!==prev.version)return error('已有更新，请刷新后再试',409)
  let next={...prev,version:version+1,at:new Date().toISOString()}
  if(prev.job?.state==='deploying')return error('自动发布中，等待验收回执',409)
  const personal=prev.job?.mode==='private'
  const projectKey=projectOf(prev)
  if(input.action!=null&&input.projectKey!=null&&input.projectKey!==projectKey)return error('请先保存项目归属',409)
  const external=projectKey!==consoleKey
  if(!external&&operator&&consoleBinding&&prev.job?.binding!==consoleBinding)
   return error('站点执行绑定已变化，请先核对原任务',409)
  const target=external&&resolveTarget(catalog.get(projectKey,prev.projectVersion))
  if(external&&(operator||input.action!=null)){
   if(!target||!prev.projectVersion)return error('请先绑定项目执行器和设计版本',409)
   if(operator?(!input.job||prev.job?.mode!=='project'||prev.job.binding!==target.fingerprint||
     input.job.mode!=='project'||input.job.binding!==prev.job.binding||input.release):input.action!=='start')
    return error('此项目仅支持独立开发并交付 PR',409)
  }
  if(prev.goal&&!operator){
   if(['start','private','schedule'].includes(input.action)){
    const g=goals.get(prev.goal)
    const mode=prev.slot.startsWith('plan-')?'private':g.spec.mode
    if(g.state!=='active'||(input.action==='schedule'?input.mode:input.action==='private'?'private':'development')!==mode||
       g.rounds.some(r=>r.planner===id&&r.steps))return error('请核对目标状态、执行方式和拆解版本',409)
   }
   if(input.action!=null&&!['start','private','schedule','unschedule'].includes(input.action))return error('不支持的目标操作',409)
   if(!input.action&&(JSON.stringify(input.dependencies??prev.dependencies)!==JSON.stringify(prev.dependencies)||
      (stage==='已验收'&&!['delivered','published'].includes(prev.job?.state))||
      (prev.stage==='已验收'&&stage!==prev.stage)))return error('目标依赖已固定，交付后才能验收',409)
  }
  if(!operator&&input.action==='schedule'){
   const item=store.get(id)
   if(item.kind!=='requirement'||prev.stage!=='已排期'||prev.job||prev.run||
      !['private','development'].includes(input.mode))return error('请先保存为已排期，或核对已有任务',409)
   const brief=projectBrief(item,prev,input.mode)
   if(brief===null)return error('请核对项目设计版本',409)
   if(!prev.note?.trim()||brief.length>6000)return error('请先保存验收说明，需求、说明与随附设计合计不超过 6000 字')
   db.run("INSERT INTO jobs VALUES (?,1,?,'waiting')",[id,brief])
   next={...next,job:{mode:input.mode,attempt:1,state:'waiting'},by:'LoopForge',
    progress:'已安排接续 · '+(input.mode==='private'?'自主任务':'看板开发')+' · 等待前置验收或空闲'}
  }else if(!operator&&input.action==='unschedule'){
   if(prev.job?.state!=='waiting')return error('任务已开始或未安排接续',409)
   db.run("DELETE FROM jobs WHERE id=? AND state='waiting'",[id])
   next={...next,job:undefined,progress:'已取消接续',by:'LoopForge'}
  }else if(prev.job?.state==='waiting'){
   return error('请先取消接续再调整需求',409)
  }else if(!operator&&['start','private'].includes(input.action)){
   const item=store.get(id)
   const task=input.action==='private'
   const revise=personal&&prev.stage==='待验收'&&prev.job.state==='delivered'
   if(prev.job&&personal!==task)return error('不能切换已有任务的执行方式',409)
   if(db.query("SELECT id FROM jobs WHERE state IN ('queued','running')").all().some(row=>task||current(row.id).job?.mode==='private'))return error('已有任务执行中，请稍后发起',409)
   if(blockers(prev,requirement).length)return error('请先验收前置需求',409)
   if(item.kind!=='requirement'||!(prev.stage==='已排期'&&!prev.job&&!prev.run||prev.job?.state==='blocked'||revise))return error('请先排期，或检查已有执行',409)
   let brief=projectBrief(item,prev,task?'private':'development')
   if(brief===null)return error('请核对项目设计版本',409)
   if(!prev.note?.trim()||brief.length>6000)return error('请先保存验收说明，需求、说明与随附设计合计不超过 6000 字')
   if(revise){
    if(typeof input.feedback!=='string'||!input.feedback.trim()||input.feedback.length>1000)return error('请填写修改意见，最多 1000 字')
    next.feedback=input.feedback.trim()
   }
   if(task&&prev.result)brief+='\n上一稿\n'+prev.result.draft+'\n修改意见\n'+next.feedback
   if(task&&prev.sources){
    const data=handoff(prev,requirement)
    if(data.error||data.waiting)return error(data.error||'请先验收前置需求',409)
    if(JSON.stringify(data.refs)!==JSON.stringify(prev.sources))return error('前置交付已变更，请重新确认需求',409)
    brief+=data.appendix
   }
   const attempt=(prev.job?.attempt||0)+1
   db.run('INSERT OR REPLACE INTO jobs VALUES (?,?,?,?)',[id,attempt,brief,'queued'])
   const route=external?{mode:'project',binding:target.fingerprint}:{mode:task?'private':undefined}
   next={...next,job:{attempt,state:'queued',...route},run:'',progress:task?'已排队 · 自主任务':external?'已排队 · '+target.repo:'已排队 · uwork4-console 前端',stage:'开发中',by:'LoopForge'}
  }else if(operator&&input.job){
   const {attempt,state,pr,build,sha}=input.job
   const u=input.usage
   if(u&&u.run===input.run&&/^run-\d+$/.test(u.run)){
    const count=v=>Number.isSafeInteger(v)&&v>=0?v:null
    next.usage={run:u.run,profile:typeof u.profile==='string'&&/^[a-z0-9-]{1,50}$/.test(u.profile)?u.profile:null,
     tokens:count(u.tokens),wallMs:count(u.wallMs),reworks:count(u.reworks),toolCalls:count(u.toolCalls),
     roles:Array.isArray(u.roles)?u.roles.filter(r=>typeof r?.role==='string'&&/^[a-z][a-z0-9-]{0,40}$/.test(r.role))
      .slice(0,20).map(r=>({role:r.role,tokens:count(r.tokens),wallMs:count(r.wallMs),reworks:count(r.reworks),toolCalls:count(r.toolCalls)})):[],
     sessions:Array.isArray(u.sessions)?u.sessions.filter(s=>typeof s==='string'&&/^[a-f0-9]{20}$/.test(s)).slice(0,20):[],
     usd:Number.isFinite(u.usd)&&u.usd>=0?u.usd:null}
   }
   if(external){
    const expected={running:'开发中',review:'待审批',delivered:'待验收',blocked:'阻塞'}
    if(!Object.hasOwn(expected,state)||stage!==expected[state]||!['queued','running','review'].includes(prev.job.state)||
      attempt!==prev.job.attempt||typeof input.progress!=='string'||input.progress.length>700||
      typeof input.run!=='string'||input.run&&!/^run-\d+$/.test(input.run)||prev.run&&input.run!==prev.run)
     return error('项目回执不匹配',409)
    if(state==='delivered'){
     const review=reviewed(id,attempt)
     if(!input.run||!Number.isSafeInteger(pr)||pr<1||!Number.isSafeInteger(build)||build<1||!review?.verified||
      !/^[a-f0-9]{40}$/.test(review.base)||!/^[a-f0-9]{40}$/.test(review.ci?.sha)||
      review.binding!==prev.job.binding||review.run!==input.run||review.pr!==pr||review.sha!==sha||review.head!==sha||
      review.status!=='OPEN'||review.checkError||review.ci?.status!=='SUCCESSFUL'||review.ci.number!==build||
      !review.preview||review.preview.headCommitHash!==sha||review.preview.targetHeadCommitHash!==review.base||
      review.preview.mergeCommitHash!==review.ci.sha)return error('请核对项目 PR、提交和 CI',409)
    }
    if(prev.progress===input.progress&&prev.job.state===state&&input.run===prev.run)return json(prev)
    db.run('UPDATE jobs SET state=? WHERE id=? AND attempt=?',[state,id,attempt])
    next={...next,job:{...prev.job,state,pr,build,sha},stage,progress:input.progress,run:input.run,by:'LoopForge'}
    writeEvent(id,next,next.progress)
    return json(next)
   }
   if(state==='deploying'){
    const release=input.release
    const row=db.query('SELECT proof FROM approvals WHERE id=? AND attempt=?').get(id,attempt)
    if(!autoRelease()||!row||stage!=='待发布'||!release?.content||
       !release.proof||!Object.entries(JSON.parse(row.proof)).every(([k,v])=>release.proof[k]===v)||
       prev.job?.attempt!==attempt||!['running','review'].includes(prev.job.state)||personal||
       !prev.run||prev.run!==input.run||!releaseMatches(reviewed(id,attempt),input.job,release))
     return error('自动交付证据不匹配',409)
    db.run('INSERT OR REPLACE INTO releases VALUES (?,?,?,?)',[id,release.main,JSON.stringify(release),Date.now()])
    db.run("UPDATE jobs SET state='deploying' WHERE id=?",[id])
    next={...next,job:{attempt,state,pr,build,sha,release:release.main},stage,progress:input.progress,by:'LoopForge'}
    writeEvent(id,next,next.progress)
    return json(next)
   }
   if(prev.goal&&!['queued','running','review','ready'].includes(prev.job?.state))return error('目标工单不在执行中',409)
   if(personal||input.job.mode==='private'){
    const {tokens}=input.job
    const expected=({running:'开发中',blocked:'阻塞',delivered:'待验收'})[state]
    if(!personal||input.job.mode!=='private'||!['queued','running'].includes(prev.job.state)||
      !expected||stage!==expected||attempt!==prev.job.attempt||input.release||pr||sha||build||
      typeof input.progress!=='string'||input.progress.length>700||typeof input.run!=='string'||
      (prev.run&&input.run!==prev.run)||(input.run&&!/^run-\d+$/.test(input.run))||
      (tokens!=null&&(!Number.isSafeInteger(tokens)||tokens<0)))return error('任务回执不匹配',409)
    if(state==='delivered'){
     const r=input.result
     if(!input.run||!['plan','draft','inspect'].every(k=>typeof r?.[k]==='string'&&r[k].trim()&&[...r[k]].length<=(k==='draft'?8000:1200))||
       !/^PASS[ \t]*\r?\n\s*\S/.test(r.inspect))return error('缺少交付物或审查依据',409)
     next.result={plan:r.plan,draft:r.draft,inspect:r.inspect,attempt}
    }
    if(prev.progress===input.progress&&prev.job.state===state&&prev.run===input.run)return json(prev)
    db.run('UPDATE jobs SET state=? WHERE id=? AND attempt=?',[state,id,attempt])
    next={...next,job:{attempt,state,mode:'private',tokens},stage,progress:input.progress,run:input.run,by:'LoopForge'}
   }else{
   if(!prev.job||attempt!==prev.job.attempt||!['running','blocked','review','ready'].includes(state)||
      (prev.run&&input.run!==prev.run)||!stages.includes(stage)||typeof input.progress!=='string'||input.progress.length>700)return error('回执不匹配',409)
   if(state==='ready'){
    if(!/^[a-f0-9]{40}$/.test(input.release?.main)||!input.release.content)return error('发布包无效')
    db.run('INSERT OR REPLACE INTO releases VALUES (?,?,?,?)',[id,input.release.main,JSON.stringify(input.release.content),Date.now()])
   }else db.run('DELETE FROM releases WHERE id=?',[id])
   if(prev.progress===input.progress&&prev.job.state===state&&prev.job.release===input.release?.main)return json(prev)
   db.run('UPDATE jobs SET state=? WHERE id=? AND attempt=?',[state,id,attempt])
   next={...next,job:{attempt,state,pr,build,sha,release:input.release?.main},stage,progress:input.progress,run:input.run,by:'LoopForge'}
   }
  }else if(operator&&input.published&&prev.job?.state==='ready'&&prev.job.release===input.published){
   db.run('UPDATE jobs SET state=? WHERE id=?',['published',id])
   db.run('DELETE FROM releases WHERE id=?',[id])
   next={...next,stage:'待验收',by:'LoopForge',job:{...prev.job,state:'published'},progress:'已发布 main '+input.published+' · 请验收'}
  }else if(operator){
   if(personal||prev.goal)return error('需要任务回执',409)
   if(!/^run-\d+$/.test(input.run)||typeof input.progress!=='string'||!input.progress||input.progress.length>500||
     (prev.run&&prev.run!==input.run)||!stages.includes(stage))return error('运行记录不匹配')
   if(prev.run===input.run&&prev.progress===input.progress)return json(prev)
   next={...next,run:input.run,progress:input.progress,stage,by:'LoopForge'}
  }else{
   if(external&&prev.job?.state==='blocked'&&stage!==prev.stage)return error('请重新开发后再验收',409)
   if(external&&prev.job&&prev.job.state!=='blocked'&&(
     stage!==prev.stage&&!(prev.job.state==='delivered'&&prev.stage==='待验收'&&stage==='已验收')||
     ['queued','running','review'].includes(prev.job.state)&&note?.trim()!==prev.note))return error('项目交付后才能验收',409)
   if(personal&&stage!==prev.stage&&!(prev.stage==='待验收'&&stage==='已验收'&&prev.job.state==='delivered'&&prev.result?.attempt===prev.job.attempt))
    return error('自主任务由工作流交付后才能验收',409)
   if(personal&&['queued','running'].includes(prev.job.state)&&note?.trim()!==prev.note)return error('执行中不能更改验收标准',409)
   if(['queued','running','review','ready'].includes(prev.job?.state)&&stage!==prev.stage)return error('执行阶段由工作流管理',409)
   if(!stages.includes(stage)||!['P0','P1','P2','P3','待定'].includes(priority)||
     !['待排期','M0','M1','M2','M3','M4','M5'].includes(milestone)||
     typeof owner!=='string'||owner.length>60||typeof note!=='string'||note.length>1000)return error('请检查字段')
   if(['已验收','阻塞'].includes(stage)&&!note.trim())return error('请填写验收依据或阻塞原因')
   if(stage==='已验收'&& !['已验收','待验收'].includes(prev.stage))return error('请先提交到待验收阶段')
   const dependencies=input.dependencies??prev.dependencies??[]
   const issue=dependencyError(id,dependencies,requirement)
   if(issue)return error(issue)
   const key=input.projectKey??projectKey
   const project=typeof key==='string'&&catalog.get(key)
   if(!project)return error('项目不存在',409)
   const changed=key!==projectKey
   const pinned=changed?undefined:prev.projectVersion
   const design=input.projectVersion??pinned??project.version
   if(design!==pinned&&design!==project.version)return error('项目设计已更新，请刷新',409)
   if((changed||pinned&&design!==pinned)&&(prev.job||prev.run||prev.goal||prev.stage==='已验收'))
    return error('已执行或验收的工单不能更换项目或设计版本',409)
   if(changed&&catalog.referenced(id))return error('已有其他需求引用，请先解除关联',409)
   if(dependencies.some(dep=>projectOf(current(dep))!==key))return error('前置需求必须属于同一项目',409)
   if(!connected&&agents&&(input.agentRef!==undefined||prev.agentRef)){
    const ref=input.agentRef===undefined?prev.agentRef:input.agentRef
    if(ref!==(prev.agentRef||'')&&(prev.job||prev.run||prev.goal||prev.stage==='已验收'))
     return error('已交付或验收的工单不能更换 Agent',409)
    if(ref==='')delete next.agentRef
    else{
     const agent=agents.get(ref)
     if(!agent||store.get(id).kind!=='requirement')return error('请为需求选择有效的 Agent 版本',409)
     const tools=catalog.get(key,design)?.tools
     if(tools&&agent.tools&&tools!==agent.tools)return error('Agent 的工具提交与项目设计不一致',409)
     next.agentRef=ref
    }
   }
   next={...next,projectKey:key,projectVersion:design}
   if(JSON.stringify(dependencies)!==JSON.stringify(prev.dependencies||[])&&prev.sources)return error('接续后不能修改依赖',409)
   if(JSON.stringify(dependencies)!==JSON.stringify(prev.dependencies||[])&&
     (prev.run||prev.job)&&prev.job?.state!=='blocked')return error('开始执行后不能修改依赖',409)
   if(stage==='待合并'&&prev.stage!==stage)return error('待合并由工作流管理',409)
   if(['已验收','开发中','待审批','待合并','待发布','待验收'].includes(stage)&&stage!==prev.stage&&blockers({dependencies},requirement).length)return error('请先验收前置需求',409)
   next={...next,priority,milestone,stage,owner,dependencies,note:note.trim(),by:'看板'}
  }
  const reply=next.by==='LoopForge'?next.progress:`${stage} · ${priority} · ${milestone}`+(next.note?'\n'+next.note:'')
  writeEvent(id,next,reply)
  return json(next)
 }
 function writeEvent(id,next,reply){
  if(consoleBinding&&projectOf(next)===consoleKey&&next.job&&!next.job.binding){
   const prior=current(id).job
   next.job.binding=prior?.attempt===next.job.attempt?prior.binding:consoleBinding
  }
  if(next.usage?.run!==next.run)delete next.usage
  store.append(id,'status/'+next.version,next.by,reply)
  db.run('INSERT INTO events VALUES(?,?,?)',[id,next.version,JSON.stringify(next)])
 }
 function rollout(input){
  if(input.action==='poll'){
   publisher={digest:input.digest,at:Date.now()}
   if(!autoRelease())return json(null)
   const row=db.query("SELECT releases.* FROM releases JOIN jobs USING(id) WHERE jobs.state='deploying' ORDER BY created LIMIT 1").get()
   if(!row)return json(null)
   const prev=current(row.id)
   if(prev.job?.state!=='deploying'||prev.job.release!==row.sha||
      consoleBinding&&prev.job.binding!==consoleBinding)return error('发布记录不一致',409)
   return json({id:row.id,version:prev.version,...JSON.parse(row.content)})
  }
  const {id,version,main,outcome,live}=input
  const prev=current(id)
  if(prev.rollout&&prev.rollout.main===main&&prev.rollout.outcome===outcome&&prev.rollout.version===version&&prev.rollout.live===live)
   return json({ok:true})
  if(!['passed','reverted','refused'].includes(outcome)||prev.version!==version||
     prev.job?.state!=='deploying'||prev.job.release!==main||
     !/^[a-f0-9]{40}$/.test(live)||(outcome==='passed')!==(live===main))return error('自动发布回执不匹配',409)
  const ok=outcome==='passed'
  const state=ok?'published':'blocked'
  const progress='PR #'+prev.job.pr+' · '+main.slice(0,10)+' · '+(ok?'自动发布及技术验收通过':
   (outcome==='reverted'?'异常已回滚':'未切换')+' · 当前 '+live.slice(0,10)+' · 请核对')
  db.run('UPDATE jobs SET state=? WHERE id=?',[state,id])
  db.run('DELETE FROM releases WHERE id=?',[id])
  writeEvent(id,{...prev,job:{...prev.job,state},progress,version:version+1,at:new Date().toISOString(),
   by:'LoopForge',stage:ok?'已验收':'阻塞',rollout:{main,outcome,live,version}},progress)
  return json({ok:true})
 }

 return async function handle(req:Request,{workerAccess=false,publisherAccess=false,verified=undefined}={}){
   const {pathname:p,search}=new URL(req.url),method=req.method
   if(!connected&&p!=='/board'&&!p.startsWith('/v1/'))return error('Not found',404)
   if(p==='/rollout'){
    if(!publisherAccess||method!=='POST'||!connected)return error('Forbidden',403)
    const data=await req.json()
    return db.transaction(()=>rollout(data))()
   }
   if(p==='/goals'){
    if(!workerAccess||!connected)return error('Forbidden',403)
    if(method==='GET')return json(goals.get(new URL(req.url).searchParams.get('id')||'')||null)
    if(method!=='POST'||!req.headers.get('content-type')?.startsWith('application/json'))return error('Expected JSON')
    try{return json(goals.control(await req.json()))}
    catch(e){return error(e.message,409)}
   }
   if(p==='/board'&&method==='GET')return list()
   const review=p.match(/^\/review\/(fb_[a-z0-9_]+)$/)
   if(review&&method==='GET'){
    const id=review[1],job=current(id).job
    const row=job?.pr&&db.query('SELECT payload FROM reviews WHERE id=? AND attempt=?').get(id,job.attempt)
    const saved=row&&JSON.parse(row.payload)
    if(!saved||saved.pr!==job.pr||saved.sha!==job.sha)return error('审阅记录尚未同步，请稍后刷新',404)
    const decisions=db.query('SELECT change,stamp FROM decisions WHERE id=? ORDER BY stamp DESC LIMIT 50').all(id)
    return json({...saved,audit:decisions.map(d=>({...JSON.parse(d.change),at:d.stamp}))})
   }
   if(p==='/release'&&method==='POST'&&publisherAccess){
    const data=await req.json()
    const {id,version,sha}=data
    const prev=current(id)
    if(prev.version!==version||prev.job?.state!=='ready'||prev.job.release!==sha||
       consoleBinding&&prev.job.binding!==consoleBinding)return error('请刷新后重试',409)
    if(data.confirm===true)return db.transaction(()=>save({id,version,published:sha},true))()
    const row=db.query('SELECT content FROM releases WHERE id=? AND sha=?').get(id,sha)
    return row?json(JSON.parse(row.content)):error('版本未就绪',409)
   }
   if(p==='/operator'&&!workerAccess)return error('Forbidden',403)
   if(p==='/operator'&&method==='GET'&&connected)return pending()
   if(method==='POST'&&(p==='/board'||p==='/operator')){
    if(p==='/operator'&&!connected)return error('Forbidden',403)
    if(!req.headers.get('content-type')?.startsWith('application/json'))return error('Expected JSON')
    const data=await req.json().catch(()=>null)
    if(p==='/board'&&['readTopology','saveTopology'].includes(data?.action)){
     try{return json(topology(data))}
     catch(e){return error(e.message,409)}
    }
    if(p==='/board'&&data?.action==='saveProject'){
     try{return json(db.transaction(()=>catalog.save(data))())}
     catch(e){return error(e.message,409)}
    }
    if(p==='/board'&&agents&&['saveAgent','readAgents'].includes(data?.action)){
     try{return json(data.action==='readAgents'?agents.list():agents.save(data))}
     catch(e){return error(e.message,409)}
    }
    if(!connected&&['exportTask','importReceipt'].includes(data?.action)){
     try{return json(db.transaction(()=>{
      if(typeof data.id!=='string')throw Error('缺少任务编号')
      const state=current(data.id)
      const agent=state.agentRef&&agents?.get(state.agentRef)
      if(state.agentRef&&!agent)throw Error('工单绑定的 Agent 版本缺失')
      return handover({input:data,agent,verified,ticket:store.get(data.id),state,design:catalog.get(projectOf(state),state.projectVersion),
       blocked:blockers(state,requirement).length,writeEvent})
     })())}catch(e){return error(e.message,409)}
    }
    if(!connected&&data?.action!=null)return error('单机模式未连接执行器',409)
    if(p==='/operator'&&data?.action==='preflight')return db.transaction(()=>preflight(data))()
    if(p==='/operator'&&data?.action==='advance'){
     if(consoleBinding&&data.site!==consoleBinding)return error('执行端与工单服务站点配置不一致',409)
     goals.tick()
     advance()
     return pending(data.projects)
    }
    if(p==='/operator'&&data?.review){
     const {id,attempt,review}=data
     const ticket=current(id)
     if(projectOf(ticket)===consoleKey&&consoleBinding&&
        (ticket.job?.binding!==consoleBinding||review.binding!==consoleBinding))return error('站点审查绑定不一致',409)
     if(projectOf(ticket)!==consoleKey&&(ticket.job?.mode!=='project'||review.binding!==ticket.job.binding||
      !['queued','running','review'].includes(ticket.job.state)))return error('项目审查不匹配',409)
     const job=db.query('SELECT attempt FROM jobs WHERE id=?').get(id)
     if(!job||job.attempt!==attempt||!Number.isSafeInteger(review.pr)||!/^[a-f0-9]{40}$/.test(review.sha))return error('任务不匹配',409)
     db.transaction(()=>{
      for(const r of review.reviews||[]){
       const event={pr:review.pr,sha:review.head,user:r.user,status:r.status,date:r.at}
       db.run('INSERT OR IGNORE INTO decisions VALUES (?,?,?,?)',[id,attempt,JSON.stringify(event),review.at])
      }
      db.run('INSERT OR REPLACE INTO reviews VALUES (?,?,?)',[id,attempt,JSON.stringify(review)])
     })()
     return json({ok:true})
    }
    return db.transaction(()=>save(data,p==='/operator'))()
   }
   return store.handle(req,p)
 }
}
