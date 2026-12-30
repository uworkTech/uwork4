import {Database} from 'bun:sqlite'
import {timingSafeEqual} from 'node:crypto'
import {existsSync,mkdirSync} from 'node:fs'
import {isIPv4} from 'node:net'
import {isAbsolute,join} from 'node:path'
import {agentCatalog} from '../workspace/agents'
import {createBoard} from '../board'
import {initializeHosted} from '../storage/hosted'
import {createJournal} from '../storage/journal'
import {sessions} from '../hosted/session'
import {mysqlStore} from '../storage/mysql-store'
import {boundTarget,loadTargets} from '../config/project-execution.mjs'
import {loadSite} from '../config/site-config.mjs'

type Env=Record<string,string|undefined>
type Access={workerAccess:boolean,publisherAccess:boolean}
type Browser=(req:Request,db:Database,handle:ReturnType<typeof createBoard>)=>Promise<Response>
type Runtime={
 dir:string,port:number,host:string,store:'mysql'|'sqlite',browser?:Browser,
 site?:ReturnType<typeof loadSite>,token?:string,env:Env
}

const noPrivileges={workerAccess:false,publisherAccess:false}
function authorize(config:Runtime,req:Request,server):Access|null{
 if(config.browser){
  const host=req.headers.get('host'),origin=req.headers.get('origin')
  if((host!=='127.0.0.1:'+server.port&&!(config.store==='mysql'&&host==='localhost:'+server.port))||(origin!==null&&origin!=='http://'+host)||
     (!['GET','POST'].includes(req.method)||req.method==='POST'&&!origin)||
     (!['same-origin','none',null].includes(req.headers.get('sec-fetch-site'))&&new URL(req.url).pathname!=='/'))return null
  return noPrivileges
 }
 const supplied=Buffer.from(req.headers.get('authorization')||'')
 const expected=Buffer.from('Bearer '+config.token)
 if(supplied.length!==expected.length||!timingSafeEqual(supplied,expected))return null
 if(!config.site)return noPrivileges // token-protected preview on loopback only
 const peer=server.requestIP(req)?.address
 const {worker,publisher}=config.site.inbox
 if(peer!==worker&&peer!==publisher)return null
 return {workerAccess:peer===worker,publisherAccess:peer===publisher}
}

function serve(config:Runtime){
 const {dir,port,host,browser,site,store,env}=config
 if(!isAbsolute(dir)||!Number.isInteger(port)||port<0||port>65535)throw Error('无效端口或工作目录')
 const conflicts=browser?['inbox.db','projects.sqlite','agents.sqlite']:['inbox.db','workbench.sqlite']
 if(store==='mysql')conflicts.push('projects.sqlite')
 if(conflicts.some(file=>existsSync(join(dir,file))))throw Error('工作区布局冲突，请使用独立目录并先完成离线迁移')
 if(store==='sqlite'&&existsSync(join(dir,'initialized')))throw Error('Hosted workspace cannot be opened in SQLite mode')
 const targets=site?loadTargets(site,env.UWORK_EXECUTION_FILE||''):new Map()
 const credentials=env.CREDENTIALS_DIRECTORY
 if(store==='mysql'&&(!credentials||!isAbsolute(credentials)||
    !existsSync(join(credentials,'mysql.json'))))throw Error('缺少 MySQL 凭据')
 mkdirSync(dir,{recursive:true,mode:0o700})
 const hosted=!!browser&&store==='mysql'
 const authorizeSession=hosted?sessions(dir,port):null
 if(hosted){
  if(existsSync(join(dir,'workbench.sqlite')))throw Error('Use a separate hosted workspace')
  initializeHosted(credentials!)
 }
 const mysql=store==='mysql'?mysqlStore(credentials!):null
 const db=mysql?.project??new Database(join(dir,browser?'workbench.sqlite':'projects.sqlite'),{create:true})
 let catalog:Database|undefined
 try{
  if(browser)db.exec('PRAGMA foreign_keys=ON; PRAGMA busy_timeout=3000; PRAGMA journal_mode=WAL')
  // Keep the site Agent catalog outside the revisioned MySQL working set.
  if(site)catalog=new Database(join(dir,'agents.sqlite'),{create:true})
  const handle=createBoard(db,{
   agents:browser?agentCatalog(db):catalog?agentCatalog(catalog):null,
   connected:!!site,repository:site?.oneDev.repo,consoleBinding:site?.fingerprint,
   legacyNote:site?env.UWORK_LEGACY_NOTE||'':'',
   autoRelease:()=>!!site&&env.CONSOLE_AUTO_RELEASE==='1',
   resolveTarget:p=>boundTarget(targets,p)
  })
  if(hosted)createJournal(db)
  mysql?.load()
  const server=Bun.serve({
   hostname:host,port,maxRequestBodySize:(browser?4:10)*1024*1024,
   async fetch(req,listener){
    const access=authorize(config,req,listener)
    if(!access)return Response.json({error:'Forbidden'},{status:403})
    if(authorizeSession){
     const path=new URL(req.url).pathname
     // Cookies are not scoped to a port. Keep the workbench on the IP
     // literal and bundled Gitea on localhost, even when opened via localhost.
     if(req.headers.get('host')==='localhost:'+port)
       return req.method==='GET'?Response.redirect('http://127.0.0.1:'+port+'/',303):new Response('Forbidden',{status:403})
     if(path!=='/health'){
      const response=await authorizeSession(req)
      if(response)return response
     }
     if(!path.startsWith('/inbox/')&&!['/bootstrap','/health','/observations'].includes(path))
       return browser!(req,db,handle)
    }
    const run=async()=>{
      if(hosted)mysql!.refresh()
      return browser?browser(req,db,handle):handle(req,access)
    }
    return mysql?mysql.serve(run):run()
   },
   error(){return Response.json({error:'请求未完成，请检查工作区和输入'},{status:500})}
  })
  return {url:server?.url,async close(){await server.stop(true);catalog?.close();db.close()}}
 }catch(e){catalog?.close();db.close();throw e}
}

export function browserServer(dir:string,port:number,container:boolean,browser:Browser){
 return serve({dir,host:container?'0.0.0.0':'127.0.0.1',port,store:'sqlite',browser,env:{}})
}

export function hostedServer(dir:string,port:number,browser:Browser){
 if(!port)throw Error('Hosted port required')
 return serve({dir,host:'0.0.0.0',port,store:'mysql',browser,env:{CREDENTIALS_DIRECTORY:dir}})
}

export function siteServer(env:Env,preview=false){
 const {STATE_DIRECTORY:dir,INBOX_TOKEN:token,INBOX_BIND:host,INBOX_STORE:store}=env
 if(!dir||!token||!/^[a-f0-9]{64}$/.test(token))throw Error('站点缺少工作目录或服务凭据')
 const port=Number(env.PORT??18174)
 if(preview){
  if(host||store||env.UWORK_SITE_FILE||env.UWORK_MODE)throw Error('预览不允许站点配置')
  return serve({dir,host:'127.0.0.1',port,store:'sqlite',token,env})
 }
 if(!host||!isIPv4(host)||!env.UWORK_SITE_FILE||(store!=='mysql'&&store!=='sqlite'))
  throw Error('站点需显式配置 INBOX_BIND、INBOX_STORE 和 UWORK_SITE_FILE')
 const site=loadSite(env.UWORK_SITE_FILE)
 return serve({dir,host,port,store,token,site,env})
}
