import {test,expect} from 'bun:test'
import {mkdtempSync,rmSync,statSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {connections,workflowBinding} from '../src/hosted/connections'
import {sessions} from '../src/hosted/session'
import {forge} from '../src/integrations/forge.mjs'
import {bindingsFor} from '../src/hosted/dispatch'

const action=(data:object)=>new Request('http://127.0.0.1/connections',{method:'POST',
 headers:{'Content-Type':'application/json'},body:JSON.stringify(data)})

test('model secret stays server-side, is scoped to an endpoint and only sends explicit input',async()=>{
 const dir=mkdtempSync(join(tmpdir(),'model-'))
 const apiKey=crypto.randomUUID(),baseURL='https://model.example.org/v1'
 let calls=0
 const connect=connections(dir,async(url,options)=>{
  calls++
  expect(url).toBe(baseURL+'/chat/completions')
  expect(options.redirect).toBe('error')
  expect(options.headers.Authorization).toBe('Bearer '+apiKey)
  expect(JSON.parse(options.body).messages[1].content).toBe('hello')
  return Response.json({choices:[{message:{content:'draft'}}]})
 })
 try{
  const data={action:'model',model:'test',baseURL,apiKey}
  for(const endpoint of ['http://example.org','https://user@host','https://host?key=a','file:///tmp/']){
   expect((await connect(action({...data,baseURL:endpoint}))).status).toBe(400)
  }
  expect((await connect(action(data))).status).toBe(200)
  expect(statSync(join(dir,'model.json')).mode&0o777).toBe(0o600)
  expect(await (await connect(new Request('http://localhost/connections'))).text()).not.toContain(apiKey)
  expect((await connect(action({...data,apiKey:'',baseURL:baseURL+'2'}))).status).toBe(400)
  expect(calls).toBe(0)
  expect(await (await connect(action({action:'draft',brief:'hello'}))).json()).toEqual({draft:'draft'})
  expect(calls).toBe(1)
  await connect(action({action:'remove-model'}))
  expect((await connect(action({action:'draft',brief:'hello'}))).status).toBe(400)
 }finally{rmSync(dir,{recursive:true,force:true})}
})

test('LoopForge setup validates workflow, never submits a run and strips credentials',async()=>{
 const dir=mkdtempSync(join(tmpdir(),'workflow-'))
 const data={action:'loopforge',origin:'https://lf.example.org',name:'test',password:crypto.randomUUID(),
  workflowId:'review',projectId:'demo',sandboxProfileId:'dev'}
 const calls:string[]=[]
 const connect=connections(dir,async(url,options)=>{
  calls.push(options.method+' '+url)
  if(url.endsWith('/auth/password'))return new Response('',{headers:{'Set-Cookie':'session=test'}})
  return Response.json([{id:'review',projectId:'demo',sandboxProfileId:'dev'}])
 })
 try{
  expect((await connect(action({...data,projectId:'wrong'}))).status).toBe(400)
  expect(()=>workflowBinding(dir)).toThrow()
  const res=await connect(action(data))
  expect(res.ok).toBe(true)
  expect(await res.text()).not.toContain(data.password)
  expect((await connect(action({...data,name:'other',password:''}))).status).toBe(400)
  expect(calls).toHaveLength(4)
  expect(calls.every(path=>path.endsWith('/workflows')||path.endsWith('/auth/password'))).toBe(true)
  const cfg=bindingsFor(dir,{demo:{executor:{type:'loopforge',profile:'saved'}}})
  expect(JSON.stringify(cfg)).not.toContain(data.password)
  expect(cfg.demo.executor.workflowId).toBe('review')
 }finally{rmSync(dir,{recursive:true,force:true})}
})

test('hosted session gate rejects missing credentials and anonymous configuration reads',async()=>{
 const dir=mkdtempSync(join(tmpdir(),'session-'))
 try{
  expect(()=>sessions(dir,18175)).toThrow()
  writeFileSync(join(dir,'admin-password'),crypto.randomUUID())
  const gate=sessions(dir,18175)
  expect((await gate(new Request('http://localhost/connections')))?.status).toBe(401)
  const repo={provider:'gitea',repo:'team/app',origin:'http://localhost:3000',bundled:true}
  expect(()=>forge(repo)).toThrow()
  expect(()=>forge({...repo,origin:'http://example.org'},()=>null)).toThrow()
 }finally{rmSync(dir,{recursive:true,force:true})}
})
