import type {Database} from 'bun:sqlite'

// Read the first receipt per run and the latest event for that ticket.
// A repeated save after delivery must never count as a second run.
export function observations(db:Database){
 const rows=db.query(`WITH receipt AS (
  SELECT id,json_extract(data,'$.run') AS run,min(version) AS first
  FROM events WHERE json_extract(data,'$.run') GLOB 'local-*'
  GROUP BY id,json_extract(data,'$.run')
 ), latest AS (SELECT id,max(version) AS last FROM events GROUP BY id)
 SELECT e.id,e.data,l.data AS current FROM receipt r JOIN latest t USING(id)
 JOIN events e ON e.id=r.id AND e.version=r.first
 JOIN events l ON l.id=r.id AND l.version=t.last
 ORDER BY e.rowid DESC`).all() as any[]
 return rows.map(({id,data,current})=>{
  const first=JSON.parse(data),last=JSON.parse(current)
  const {run,profile,revision,agentRef,agentDigest,executor,workflowRun,tokens,wallMs,toolCalls,sessions,review,designVersion,tools}=first.usage
  return {id,run,project:first.projectKey,at:first.at,designVersion,agentRef,agentDigest,executor,
   reportedAgent:profile,reportedVersion:revision,workflowRun,tools,tokens,wallMs,toolCalls,sessions,
   ...(workflowRun?{reworks:first.usage.reworks,usd:first.usage.usd,roles:first.usage.roles}:{}),
   provider:review?.provider,number:review?.number,checkedAt:review?.checkedAt,
   stage:run===last.run?last.stage:'已被后续交付替代'}
 })
}
