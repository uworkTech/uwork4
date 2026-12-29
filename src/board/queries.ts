import {blockers,milestones} from './planning.mjs'

export const stages=['待评估','已排期','开发中','待审批','待合并','待发布','待验收','已验收','暂缓','阻塞']

export function boardQuery({db,store,catalog,agents,resolveTarget,events}){
 const {log,current,requirement}=events
 // Read the latest receipt for each run, even when it predates the 50 visible events.
 const runHistory=db.query(`SELECT json_extract(data,'$.run') AS run,
  json_extract(data,'$.usage') AS usage,json_extract(data,'$.job.tokens') AS tokens,
  json_extract(data,'$.job.attempt') AS attempt,json_extract(data,'$.job.pr') AS pr,max(version)
  FROM events WHERE id=? AND (json_extract(data,'$.run') GLOB 'run-[0-9]*' OR json_extract(data,'$.run') GLOB 'local-*')
  GROUP BY json_extract(data,'$.run') ORDER BY max(version) DESC`)
 return function list(){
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
  return {items,stages,projects,...(agents?{agents:agents.summaries()}:{}),designs:[...versions.values()],total:items.length,milestones:milestones(items)}
 }
}
