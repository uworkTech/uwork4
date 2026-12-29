import {createHash} from 'node:crypto'
import {assess,decide} from './delivery.mjs'

const hash=s=>typeof s==='string'&&/^[a-f0-9]{40}$/.test(s)
export function digest(content){
 const ordered=Object.keys(content).sort().map(k=>[k,content[k]])
 return createHash('sha256').update(JSON.stringify(ordered)).digest('hex')
}

// Recompute the level on the actual diff. L2 still gets automatic review only.
export function mergeProof(review){
 if(!review?.changes?.length||!hash(review.sha)||!hash(review.base)||!hash(review.ci?.sha)||
    review.preview?.mergeStrategy!=='CREATE_MERGE_COMMIT')return null
 const risk=assess(review.changes,review.head===review.sha)
 if(!['L0','L1'].includes(risk.level)||risk.level!==review.risk?.level||
    decide({...review,risk}).mode!=='auto')return null
 return {pr:review.pr,level:risk.level,head:review.sha,base:review.base,preview:review.ci.sha,build:review.ci.number}
}

export async function mergeOnce(job,proof,save,submit){
 if(!proof||job.mergeIntent)return
 job.mergeIntent={...proof,at:Date.now()}
 save()
 // The server may have committed even if the response is lost. No retry.
 try{
  await submit()
  job.mergeIntent.response='ok'
 }catch(e){
  job.mergeIntent.response=e.status?'HTTP '+e.status:'unknown'
 }
 save()
}

export function matchesMerge(proof,p,preview,main,parents,sameTree){
 return !!proof&&p.status==='MERGED'&&p.number===proof.pr&&p.mergeStrategy==='CREATE_MERGE_COMMIT'&&
  preview?.mergeCommitHash===main&&preview.headCommitHash===proof.head&&
  preview.targetHeadCommitHash===proof.base&&parents===proof.base+' '+proof.head&&sameTree
}

export function releaseMatches(review,job,release){
 const proof=release?.proof
 if(!proof||!hash(release.main)||!hash(proof.preview)||!hash(proof.head)||!hash(proof.base)||
    !review?.changes?.length||!review.verified||review.checkError||review.status!=='MERGED'||
    review.pr!==job.pr||review.pr!==proof.pr||review.base!==proof.base||
    review.head!==proof.head||review.sha!==proof.head||job.sha!==proof.head||
    review.main?.status!=='SUCCESSFUL'||review.main.sha!==release.main||review.main.number!==job.build||
    !review.reviews?.every(r=>['APPROVED','EXCLUDED'].includes(r.status)))return false
 const level=assess(review.changes).level
 return ['L0','L1'].includes(level)&&level===proof.level&&level===review.risk?.level&&
  proof.candidate===digest(release.content)&&/^[a-f0-9]{64}$/.test(proof.previous)
}
