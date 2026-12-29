import {observations} from './observations'
import {knowledgeReader} from './knowledge'
import {readFileSync} from 'node:fs'
import {dataDirectory,settings} from './settings.mjs'
import {join} from 'node:path'
import {browserServer,siteServer} from './runtime'

export function localServer(dir:string,port=18175,container=false){
 const knowledge=knowledgeReader(settings(dir))
 const read=(name:string)=>readFileSync(join(import.meta.dir,name),'utf8')
 const assets=new Map([
  ['/',[read('local.html'),'text/html']],
  ['/style.css',[['style.css','deploy.css','inbox.css','knowledge.css'].map(read).join('\n'),'text/css']],
  ['/local.js',[['language.js','deploy.js','inbox.js','knowledge.js','local.js'].map(read).join('\n'),'text/javascript']]
 ])
 return browserServer(dir,port,container,async(req,db,handle)=>{
  const path=new URL(req.url).pathname
  const asset=assets.get(path)
  let response
  if(req.method==='GET'&&path==='/health'){
   db.query('SELECT 1 FROM tickets LIMIT 1').get()
   response=new Response('uwork4-ready')
  }else if(req.method==='GET'&&asset){
   response=new Response(asset[0],{headers:{'Content-Type':asset[1]+'; charset=utf-8'}})
  }else if(path==='/observations'&&req.method==='GET'){
   response=Response.json(observations(db))
  }else if(path==='/knowledge'&&req.method==='POST'&&req.headers.get('content-type')==='application/json'){
   response=await knowledge(await req.json())
  }else if(path.startsWith('/inbox/')&&['GET','POST'].includes(req.method)){
   const url=new URL(req.url)
   url.pathname=path.slice('/inbox'.length)
   response=await handle(new Request(url,req))
  }else return new Response('Not found',{status:404})
  response.headers.set('Cache-Control','no-store')
  response.headers.set('X-Content-Type-Options','nosniff')
  response.headers.set('Content-Security-Policy',"default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; connect-src 'self' data: blob:; img-src 'self' blob: data:; frame-ancestors 'none'; base-uri 'none'; form-action 'self'")
  return response
 })
}

export function startWorkbench(env:Record<string,string|undefined>=process.env){
 const mode=env.UWORK_MODE??'local'
 if(mode==='site')return siteServer(env)
 if(mode!=='local'||['INBOX_TOKEN','INBOX_STORE','INBOX_BIND','UWORK_SITE_FILE','UWORK_EXECUTION_FILE','CONSOLE_AUTO_RELEASE'].some(k=>env[k]!==undefined))
  throw Error('部署模式不明确，请清除站点配置或使用 UWORK_MODE=site')
 return localServer(env.UWORK_DATA||dataDirectory(),Number(env.PORT??18175),env.UWORK_CONTAINER==='1')
}

if(import.meta.main){
 const {url}=startWorkbench()
 console.log('uwork4',String(url))
}
