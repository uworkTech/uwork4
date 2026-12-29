import {test,expect} from 'bun:test'
import {Database} from 'bun:sqlite'
import {mkdtempSync,rmSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {localServer} from '../local'
import {dispatch} from '../dispatch'
import {createHash} from 'node:crypto'

test('异步编排只派发一次，验证原运行和当前轮产物，汇总已验收交付',async()=>{
 const dir=mkdtempSync(join(tmpdir(),'workflow-'))
 const server=localServer(dir,0)
 const db=new Database(join(dir,'workbench.sqlite'))
 const credentialsFile=join(dir,'login.json')
 writeFileSync(credentialsFile,JSON.stringify({name:'demo',password:'example-only'}))
 const workflow={id:'review',projectId:'demo',sandboxProfileId:'dev'}
 const head='f'.repeat(40)
 let input='',calls=0,mode='bad'
 const api=Bun.serve({hostname:'127.0.0.1',port:0,async fetch(req){
  const path=new URL(req.url).pathname
  if(path==='/api/auth/password')return new Response('',{headers:{'Set-Cookie':'session=test; Path=/'}})
  if(req.headers.get('cookie')!=='session=test')return new Response('',{status:403})
  if(path==='/api/workflows')return Response.json([{...workflow,sandboxProfileId:mode==='bad'?'other':'dev'}])
  if(path==='/api/runs'&&req.method==='POST'){
   calls++
   input=(await req.json()).input
   if(mode==='lost')return new Response('',{status:504})
   return Response.json({id:'run-10'})
  }
  const task=JSON.parse(input)
  const result=JSON.stringify({schema:'uwork4.result.v1',ref:task.ref,head,number:8,agent:'demo',agentVersion:'v1',
   session:'raw-session',summary:'private-summary',tokens:999})
  if(path==='/api/runs/run-10')return Response.json({
   id:'run-10',workflowId:'review',workflowSnapshot:workflow,input:mode==='wrong'?'other':input,
   status:mode==='pending'?'running':'succeeded',usage:{totalTokens:203},timing:{wallMs:500},
   nodes:{verify:{status:'succeeded',attempt:2,toolCalls:0,sessionId:'raw-session'},
    draft:{toolCalls:3,reworkCount:1,usage:{totalTokens:122},sessionId:'raw-session'}},
   artifacts:[{id:'artifact-1',name:'delivery',runId:'run-10',nodeId:'verify',attempt:mode==='stale'?1:2,
    size:Buffer.byteLength(result),sha256:createHash('sha256').update(mode==='bad-hash'?result+'x':result).digest('hex')}]
  })
  if(path==='/api/runs/run-10/artifacts/artifact-1')return new Response(result)
  return new Response('',{status:404})
 }})
 const send=async(path,body?)=>{
  const res=await fetch(server.url.origin+'/'+path,{method:body?'POST':'GET',headers:{Origin:server.url.origin,'Content-Type':'application/json'},body:JSON.stringify(body)})
  expect(res.ok).toBe(true)
  return res.json()
 }
 try{
  const {id}=await send('inbox/v1/feedback',{clientMessageId:'work',title:'private-title',message:'private-input'})
  const save=(version,stage)=>send('inbox/board',{id,version,stage,note:'ok',owner:'',priority:'P2',milestone:'M0'})
  await save(0,'已排期')
  const executor={type:'loopforge',origin:api.url.origin,credentialsFile,workflowId:'review',projectId:'demo',sandboxProfileId:'dev'}
  const bindings={'uwork4-console':{provider:'github',origin:'https://example.org',repo:'example/workbench',executor}}
  const invoke=(action,version=2,run?)=>dispatch(db,bindings,action,id,version,(_,ref)=>head+'\t'+ref,run)
  expect((await invoke('plan',1)).adapter).toBe('loopforge')
  await expect(invoke('run',1)).rejects.toThrow('沙箱')
  expect(calls).toBe(0)
  await save(1,'已排期')
  mode='lost'
  await expect(invoke('run')).rejects.toThrow('504')
  await expect(invoke('resume')).rejects.toThrow('派发结果未知')
  mode='wrong'
  await expect(invoke('resume',2,'run-10')).rejects.toThrow('来源')
  mode='pending'
  expect((await invoke('resume',2,'run-10')).pending).toBe(true)
  await expect(invoke('resume',2,'run-100')).rejects.toThrow('不能替换')
  await expect(invoke('run')).rejects.toThrow('已派发')
  mode='wrong'
  await expect(invoke('resume')).rejects.toThrow('来源')
  mode='stale'
  await expect(invoke('resume')).rejects.toThrow('delivery')
  mode='bad-hash'
  await expect(invoke('resume')).rejects.toThrow('SHA-256')
  expect(await send('observations')).toEqual([])
  mode='ok'
  expect((await invoke('resume')).stage).toBe('待验收')
  await save(3,'已验收')
  await save(4,'已验收')
  expect(calls).toBe(1)
  const rows=await send('observations')
  expect(rows).toHaveLength(1)
  expect(rows[0]).toMatchObject({id,workflowRun:'run-10',stage:'已验收',tokens:203,wallMs:500,toolCalls:3,provider:'github',number:8})
  expect(rows[0].sessions).toHaveLength(1)
  expect(rows[0].reworks).toBe(1)
  expect(rows[0].roles[1]).toMatchObject({role:'draft',toolCalls:3,tokens:122})
  expect(JSON.stringify(rows)).not.toMatch(/raw-session|example-only|private-/)
 }finally{
  db.close()
  await api.stop(true)
  await server.close()
  rmSync(dir,{recursive:true,force:true})
 }
})
