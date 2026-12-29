import {test,expect} from 'bun:test'
import {mkdtempSync,rmSync} from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {localServer} from '../local'

test('单机工单、版本、防重、附件、审批与持久化',async()=>{
 const dir=mkdtempSync(join(tmpdir(),'workbench-'))
 let instance=localServer(dir,0)
 const send=(path:string,data?,origin=instance.url.origin)=>fetch(new URL('inbox/'+path,instance.url),{
  method:data?'POST':'GET',headers:{origin,'Content-Type':'application/json'},body:JSON.stringify(data)
 })
 const ok=async(path:string,data?)=>{
  const response=await send(path,data)
  const value=await response.json()
  expect(response.ok,JSON.stringify(value).slice(0,120)).toBe(true)
  return value
 }
 try{
  expect((await send('operator')).status).toBe(404)
  expect((await send('board',{},'https://example.org')).status).toBe(403)
  const project={action:'saveProject',key:'demo',repo:'team/demo',version:0,name:'示例',target:'v1'}
  await ok('board',project)
  const first={clientMessageId:'work-01',title:'校对',message:'第一稿',context:{extra:{projectKey:'demo'}}}
  const {id}=await ok('v1/feedback',first)
  await ok('board',{...project,version:1,target:'v2'})
  expect((await ok('v1/feedback',first)).id).toBe(id)
  expect((await send('v1/feedback',{...first,message:'不同'})).status).toBe(409)
  expect((await ok('board')).items[0].projectVersion).toBe(1)
  const path='v1/me/feedback/'+id
  const image='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/l2cAAAAASUVORK5CYII='
  const reply={clientMessageId:'reply',message:'查看附图',image}
  expect((await send(path+'/messages',{...reply,image:'data:text/html;base64,IA=='})).status).toBe(400)
  await ok(path+'/messages',reply)
  await ok(path+'/messages',reply)
  const change={id,version:0,stage:'已排期',priority:'P1',milestone:'M0',note:'图片正确',owner:'editor'}
  await ok('board',change)
  expect((await send('board',change)).status).toBe(409)
  expect((await send('board',{id,version:1,action:'start'})).status).toBe(409)
  await instance.close()
  instance=localServer(dir,0)
  const thread=await ok(path)
  expect(thread.messages.map(x=>x.body)).toEqual(['第一稿','查看附图','已排期 · P1 · M0\n图片正确'])
  const bytes=await (await send(path+'/images/'+thread.messages[1].seq)).arrayBuffer()
  expect(Buffer.from(bytes).toString('base64')).toBe(image.split(',')[1])
  expect((await send('board',{...change,version:1,stage:'已验收'})).status).toBe(400)
  const task=await ok('board',{id,version:1,action:'exportTask'})
  expect(task.design.version).toBe(1)
  const receipt={schema:'uwork4.receipt.v1',ref:task.ref,agent:'example',agentVersion:'v1',
   session:'private-session',tokens:45,summary:'已交付',delivery:'https://example.org/team/demo/pull/42'}
  const submit={id,version:1,action:'importReceipt',receipt}
  for(const field of [{ref:'wrong'},{tokens:-1},{delivery:'file:///tmp'}])
   expect((await send('board',{...submit,receipt:{...receipt,...field}})).status).toBe(409)
  expect((await ok('board',submit)).stage).toBe('待验收')
  expect((await send('board',submit)).status).toBe(409)
  const reported=await ok('board')
  expect(JSON.stringify(reported)).not.toContain('private-session')
  expect(reported.items[0].runs[0].tokens).toBe(45)
  await ok('board',{...change,version:2,stage:'已验收'})
  expect((await ok('board')).items[0].stage).toBe('已验收')
 }finally{
  await instance.close()
  rmSync(dir,{recursive:true,force:true})
 }
})
