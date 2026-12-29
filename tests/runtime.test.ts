import {test,expect} from 'bun:test'
import {randomBytes} from 'node:crypto'
import {mkdtempSync,rmSync,readdirSync,readFileSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {startWorkbench} from '../local'

const settings=(dir:string)=>({
 UWORK_MODE:'site',UWORK_SITE_FILE:join(import.meta.dir,'../examples/site.json'),
 STATE_DIRECTORY:dir,INBOX_BIND:'127.0.0.1',INBOX_STORE:'sqlite',PORT:'0',
 INBOX_TOKEN:randomBytes(32).toString('hex')
})

test('incomplete service or storage settings never create a local workspace',()=>{
 const dir=mkdtempSync(join(tmpdir(),'site-config-'))
 try{
  const env=settings(dir)
  for(const patch of [{UWORK_MODE:'unknown'},{UWORK_MODE:'local'},{UWORK_MODE:undefined},
   {INBOX_BIND:undefined},{INBOX_STORE:undefined},{INBOX_STORE:'other'},{STATE_DIRECTORY:''},
   {INBOX_TOKEN:''},{INBOX_TOKEN:'a'},{UWORK_SITE_FILE:''},{INBOX_STORE:'mysql'}])
   expect(()=>startWorkbench({...env,...patch,UWORK_DATA:dir})).toThrow()
  expect(readdirSync(dir)).toEqual([])
 }finally{rmSync(dir,{recursive:true,force:true})}
})

test('the same runtime isolates local and authenticated site traffic and preserves separate files',async()=>{
 const dir=mkdtempSync(join(tmpdir(),'site-sqlite-'))
 const env=settings(dir)
 let app=startWorkbench(env)
 const call=(path,body?,token=env.INBOX_TOKEN)=>fetch(new URL(path,app.url),{
  method:body?'POST':'GET',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},
  body:body?JSON.stringify(body):undefined})
 try{
  expect((await call('/board',null,'')).status).toBe(403)
  expect((await call('/board',null,'0'.repeat(64))).status).toBe(403)
  expect((await call('/operator')).status).toBe(200)
  expect((await call('/rollout',{action:'poll'})).status).toBe(403)
  expect((await call('/knowledge',{})).status).toBe(404)
  expect((await call('/observations')).status).toBe(404)
  const {id}=await (await call('/v1/feedback',{clientMessageId:'sample',title:'test',message:'test'})).json()
  expect(id).toBeTruthy()
  await app.close()
  app=startWorkbench(env)
  const board=await (await call('/board')).json()
  expect(board.items[0].id).toBe(id)
  expect(JSON.stringify(board)).not.toContain(env.INBOX_TOKEN)
  expect(readdirSync(dir)).toContain('agents.sqlite')
  expect(readdirSync(dir)).toContain('projects.sqlite')
  expect(()=>startWorkbench({UWORK_DATA:dir,PORT:'0'})).toThrow('工作区')
  expect(()=>startWorkbench({...env,INBOX_STORE:'mysql'})).toThrow('工作区')
 }finally{await app.close();rmSync(dir,{recursive:true,force:true})}
})

test('local database is not opened by the site entry point',async()=>{
 const dir=mkdtempSync(join(tmpdir(),'local-only-'))
 try{
  const app=startWorkbench({UWORK_DATA:dir,PORT:'0'})
  try{
   expect(await (await fetch(new URL('/health',app.url))).text()).toBe('uwork4-ready')
   expect((await fetch(new URL('/inbox/board',app.url),{method:'POST',body:'{}'})).status).toBe(403)
   expect((await fetch(new URL('/inbox/operator',app.url))).status).toBe(404)
  }finally{await app.close()}
  expect(()=>startWorkbench(settings(dir))).toThrow('工作区')
  expect(readdirSync(dir)).not.toContain('agents.sqlite')
 }finally{rmSync(dir,{recursive:true,force:true})}
})

test('a valid token and forwarded address cannot replace the actual service peer',async()=>{
 const dir=mkdtempSync(join(tmpdir(),'site-peers-'))
 const env=settings(dir)
 try{
  const config=JSON.parse(readFileSync(env.UWORK_SITE_FILE,'utf8'))
  config.inbox.worker='127.0.0.3'
  env.UWORK_SITE_FILE=join(dir,'site.json')
  writeFileSync(env.UWORK_SITE_FILE,JSON.stringify(config))
  const app=startWorkbench(env)
  try{
   const headers={Authorization:'Bearer '+env.INBOX_TOKEN,'X-Forwarded-For':config.inbox.worker}
   expect((await fetch(new URL('/board',app.url),{headers})).status).toBe(403)
   expect((await fetch(new URL('/operator',app.url),{headers})).status).toBe(403)
  }finally{await app.close()}
 }finally{rmSync(dir,{recursive:true,force:true})}
})
