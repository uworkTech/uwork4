import {goalSpec,plannerInput,readPlan,refill} from './goals.mjs'

export function supervisor({db,store,current,requirement,writeEvent}){
 db.run('CREATE TABLE IF NOT EXISTS goals(id TEXT PRIMARY KEY, state TEXT, data TEXT NOT NULL)')
 const get=id=>{
  const row=db.query('SELECT data FROM goals WHERE id=?').get(id)
  return row&&JSON.parse(row.data)
 }
 function put(g){
  g.at=new Date().toISOString()
  g.version=(g.version||0)+1
  db.run('INSERT OR REPLACE INTO goals VALUES(?,?,?)',[g.spec.id,g.state,JSON.stringify(g)])
  return g
 }
 const control=db.transaction(input=>{
  if(typeof input?.id!=='string')throw Error('缺少目标编号')
  const g=get(input.id)
  if(input.action==='create'){
   const spec=goalSpec(input)
   if(g){
    if(JSON.stringify(g.spec)!==JSON.stringify(spec))throw Error('目标编号已使用')
    return g
   }
   if(spec.context.some(id=>!requirement(id)))throw Error('引用需求不存在')
   return put({spec,nonce:crypto.randomUUID(),state:'active',rounds:[]})
  }
  if(!g||input.version!==g.version||g.state==='complete'||!['pause','resume'].includes(input.action))
   throw Error('请核对目标及版本')
  g.state=input.action==='pause'?'paused':'active'
  return put(g)
 })
 function create(g,slot,task,mode,dependencies){
  const {title,message,note}=task
  const item=store.create({title,message,clientMessageId:g.nonce+'-'+slot},'goal')
  const {id}=item
  if(item.title!==title||item.message!==message||item.kind!=='requirement'||current(id).version)
   throw Error('需求关联冲突')
  const brief=[title,message,note].join('\n')
  if(brief.length>6000)throw Error('任务超过输入上限')
  const progress='目标 '+g.spec.id+' · '+slot+' · 已安排接续'
  db.run("INSERT INTO jobs VALUES (?,1,?,'waiting')",[id,brief])
  writeEvent(id,{...current(id),version:1,at:new Date().toISOString(),stage:'已排期',priority:'P1',
   milestone:'M2',owner:'统筹',note,dependencies,goal:g.spec.id,slot,by:'统筹',progress,
   job:{mode,state:'waiting',attempt:1}},progress)
  return id
 }
 function snapshot(ids){
  return ids.map(id=>{
   const t=requirement(id)
   if(!t)throw Error('找不到关联需求 '+id)
   return {id,title:t.title.slice(0,72),stage:t.stage,pr:t.job?.pr}
  })
 }
 function reconcile(g){
  const {spec,rounds}=g
  const last=rounds.at(-1)
  const assigned=rounds.flatMap(r=>r.steps||[])
  const linked=assigned.filter(t=>t.id).map(t=>t.id)
  const progress=snapshot([...spec.context,...linked])
  const index=rounds.length
  if(!last||last.steps?.every(t=>t.id&&current(t.id).stage==='已验收')){
   if(index===spec.outcomes.length){
    g.state='complete'
    g.status='全部子任务已验收'
    return
   }
   const remaining=spec.limit-assigned.length-(spec.outcomes.length-index-1)
   const task=plannerInput(spec,index,remaining,progress)
   const planner=create(g,'plan-'+(index+1),task,'private',[])
   rounds.push({planner,remaining})
   g.status='等待拆解'
   return
  }
  const plan=current(last.planner)
  if(!last.steps){
   if(last.rejected===plan.run){
    g.status='等待在原拆解卡填写修改意见并退回'
    return
   }
   if(plan.stage==='阻塞'){
    g.status='拆解失败 · '+plan.progress
    return
   }
   if(plan.job?.state!=='delivered'){
    g.status='拆解 · '+plan.stage+' · '+plan.progress
    return
   }
   if(plan.result?.attempt!==plan.job.attempt||!plan.run)throw Error('拆解轮次不一致')
   try{last.steps=readPlan(plan.result.draft,last.remaining,progress.map(t=>t.title))}
   catch(e){
    last.rejected=plan.run
    g.state='paused'
    g.status='统筹暂停 · '+e.message
    return
   }
   last.run=plan.run
  }
  if(plan.run!==last.run)throw Error('拆解已变更')
  const states=last.steps.map(t=>t.id?current(t.id):null)
  for(const i of refill(last.steps,states)){
   const step=last.steps[i]
   const task={...step,message:[spec.target,spec.boundary,spec.outcomes[index-1],step.message].join('\n')}
   step.id=create(g,index+'-'+(i+1),task,spec.mode,step.after.map(n=>last.steps[n-1].id))
   states[i]=current(step.id)
  }
  g.status=states.map(t=>t?.stage||'等前置').join(' / ')
 }
 const update=db.transaction((id,now)=>{
  const g=get(id)
  const before=JSON.stringify(g)
  reconcile(g)
  if(g.state==='complete')g.stalled=[]
  else if(!g.checked||now-g.checked>=900000){
   g.checked=now
   g.stalled=g.rounds.flatMap(r=>[r.planner,...(r.steps||[]).map(t=>t.id)]).filter(id=>{
    const t=id&&current(id)
    return ['queued','running'].includes(t?.job?.state)&&now-Date.parse(t.at)>=900000
   })
   if(g.stalled.length)console.warn('目标有任务超过 15 分钟未更新',id,g.stalled)
  }
  if(before!==JSON.stringify(g))put(g)
 })
 function tick(now=Date.now()){
  for(const {id} of db.query("SELECT id FROM goals WHERE state='active'").all()){
   try{update(id,now)}
   catch(e){
    const g=get(id)
    g.state='paused'
    g.status='统筹暂停 · '+e.message.slice(0,120)
    put(g)
    console.error('目标暂停',id,g.status)
   }
  }
 }
 return {control,tick,get,active:id=>get(id)?.state==='active'}
}
