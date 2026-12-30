import {connections} from '../hosted/connections'
import {catalog,bundledOrigin} from '../hosted/catalog'
import {observations} from '../workspace/observations'
import {knowledgeReader} from '../workspace/knowledge'
import {browserAssets} from './assets.mjs'
import {dataDirectory,settings} from '../config/settings.mjs'
import {hostedServer,browserServer,siteServer} from './runtime'
import {readiness} from '../bootstrap/status'
import {giteaDirectory} from '../config/gitea.mjs'

export function localServer(dir:string,port=18175,container=false,hosted=false){
 const config=settings(dir)
 const knowledge=knowledgeReader(config)
 const gitea=giteaDirectory(config.gitea)
 const assets=browserAssets()
 const configure=hosted?connections(dir):null
 if(hosted){
  const home=assets.get('/')!
  home.body=home.body.replace('<body ','<body data-hosted="true" ')
   .replace('</nav>','<a href="#connections">服务设置</a></nav>')
   .replace('单机工作区 · SQLite 本地保存 · 手动验收','自托管 · MySQL · 手动验收')
 }
 const serve=hosted?hostedServer:(dir,port,handler)=>browserServer(dir,port,container,handler)
 return serve(dir,port,async(req,db,handle)=>{
  const path=new URL(req.url).pathname
  const asset=assets.get(path)
  let response
  if(path==='/connections'&&configure){
   response=await configure(req)
  }else if(req.method==='GET'&&path==='/health'){
   db.query('SELECT 1 FROM tickets LIMIT 1').get()
   response=new Response('uwork4-ready')
  }else if(req.method==='GET'&&path==='/bootstrap'){
   if(hosted&&!config.gitea){
    const repos=await catalog().catch(()=>null)
    response=Response.json({...readiness(db),gitea:repos??[],forgeUrl:bundledOrigin(),unavailable:repos===null})
   }else response=Response.json({...readiness(db),...(gitea.length?{gitea}:{})})
  }else if(req.method==='GET'&&asset){
   response=new Response(asset.body,{headers:{'Content-Type':asset.type+'; charset=utf-8'}})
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
 if(mode==='hosted'){
  if(env.UWORK_CONTAINER!=='1'||!env.UWORK_DATA||['INBOX_TOKEN','INBOX_STORE','INBOX_BIND','UWORK_SITE_FILE','UWORK_EXECUTION_FILE','CONSOLE_AUTO_RELEASE'].some(k=>env[k]!==undefined))
    throw Error('Hosted configuration required')
  return localServer(env.UWORK_DATA,Number(env.PORT??18175),true,true)
 }
 if(mode==='site')return siteServer(env)
 if(mode!=='local'||['INBOX_TOKEN','INBOX_STORE','INBOX_BIND','UWORK_SITE_FILE','UWORK_EXECUTION_FILE','CONSOLE_AUTO_RELEASE'].some(k=>env[k]!==undefined))
  throw Error('部署模式不明确，请清除站点配置或使用 UWORK_MODE=site')
 return localServer(env.UWORK_DATA||dataDirectory(),Number(env.PORT??18175),env.UWORK_CONTAINER==='1')
}
