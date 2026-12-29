import test from 'node:test'
import assert from 'node:assert/strict'
import {oneDev,oneDevCheck} from '../src/integrations/onedev.mjs'
import {mergeOnce} from '../src/delivery/release-policy.mjs'

const target={repo:'team/workbench',oneDev:10,branch:'trunk',ci:'verify'}
const head='a'.repeat(40),base='b'.repeat(40),preview='c'.repeat(40)
const ref={id:123,number:8,sourceBranch:'agent/work'}
const proof={pr:8,head,base,preview,build:23}
function mock(){
 const pr={...ref,sourceProjectId:10,targetProjectId:10,targetBranch:'trunk',status:'OPEN',
  buildCommitHash:preview,mergeStrategy:'CREATE_MERGE_COMMIT'}
 const build={projectId:10,jobName:'verify',number:23,requestId:123,refName:'refs/pulls/8/merge',status:'SUCCESSFUL',commitHash:preview}
 const data={
  'pulls/123':pr,'pulls/123/updates':[{id:1,headCommitHash:base},{id:2,headCommitHash:head}],
  'pulls/123/merge-preview':{headCommitHash:head,targetHeadCommitHash:base,mergeCommitHash:preview,mergeStrategy:pr.mergeStrategy},
  'pulls/123/reviews':[{userId:1,status:'APPROVED'}],
  'builds?offset=0&count=100':[build],
  'pulls?offset=0&count=100':[pr]
 }
 const writes=[]
 async function request(path,body){
  if(body){writes.push([path,body]);return 123}
  if(path.startsWith('projects?'))return [{id:10}]
  return structuredClone(data[path])
 }
 return {adapter:oneDev(target,request,{write:true,merge:true}),request,pr,build,data,writes}
}

test('create journals before submitting and recovers only the same project and branch',async()=>{
 const {adapter,data,pr,writes,request}=mock()
 const input={sourceBranch:ref.sourceBranch,title:'demo',description:'demo'}
 data['pulls?offset=0&count=100']=[{...pr,sourceProjectId:20}]
 const result=await adapter.open(input,()=>{assert.equal(writes.length,0);return true})
 assert.deepEqual(result,{number:8,id:123})
 assert.equal(writes[0][1].targetBranch,'trunk')
 assert.equal(await adapter.open(input,()=>false),null)
 data['pulls?offset=0&count=100']=Array(100).fill({...pr,sourceProjectId:20})
 data['pulls?offset=100&count=100']=[pr]
 assert.deepEqual(await adapter.open(input,()=>assert.fail()),result)
 await assert.rejects(oneDev(target,request).open(input,()=>true))
 assert.equal(writes.length,1)
})

test('read-only clients and changed source, approvals, builds or preview never submit a merge',async()=>{
 for(const change of [
  x=>{x.adapter=oneDev(target,x.request,{write:true})},
  x=>{x.pr.targetProjectId=99},x=>{x.pr.sourceBranch='other'},x=>{x.pr.status='DISCARDED'},
  x=>{x.pr.checkError='conflict'},x=>{x.build.number++},x=>{x.build.refName='refs/heads/trunk'},
  x=>{x.build.status='RUNNING'},x=>{x.build.requestId=12},x=>{x.build.commitHash=base},
  x=>{x.data['pulls/123/reviews'][0].status='REQUESTED_FOR_CHANGES'},
  x=>{x.data['pulls/123/updates'][1].headCommitHash=base},
  x=>{x.data['pulls/123/merge-preview'].targetHeadCommitHash=head}
 ]){
  const x=mock()
  change(x)
  let claimed=false
  await assert.rejects(x.adapter.submit(ref,proof,'msg',send=>{claimed=true;return send()}))
  assert.equal(claimed,false)
  assert.deepEqual(x.writes,[])
 }
})

test('one approved commit, one merge attempt even when the response is lost',async()=>{
 const {adapter,writes}=mock(),job={}
 const commit=send=>mergeOnce(job,proof,()=>{},async()=>{await send();throw Error('timeout')})
 await adapter.submit(ref,proof,'msg',commit)
 await adapter.submit(ref,proof,'msg',commit)
 assert.equal(job.mergeIntent.response,'unknown')
 assert.deepEqual(writes,[['pulls/123/merge','msg']])
})

test('local API check rejects unsafe origins and missing configuration before dispatch',()=>{
 const config={provider:'onedev',repo:target.repo,origin:'https://code.example.org',
  oneDevCheck:{projectId:10,ci:'verify',branch:'trunk',credentialsFile:'/credentials'}}
 for(const patch of [{origin:'http://code.example.org'},{origin:'https://name@code.example.org'},
  {provider:'github'},{oneDevCheck:{...config.oneDevCheck,projectId:null}},
  {oneDevCheck:{...config.oneDevCheck,credentialsFile:'relative'}}])
  assert.throws(()=>oneDevCheck({...config,...patch}))
})
