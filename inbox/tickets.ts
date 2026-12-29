import type {Database} from 'bun:sqlite'
import {randomBytes,createHash} from 'node:crypto'

class InputError extends Error {
 constructor(message:string,readonly status=400){super(message)}
}

function field(value:unknown,limit:number,optional=false){
 if(typeof value!=='string'||value.includes('\0')||value.length>limit||(!optional&&!value.trim()))
  throw new InputError('请检查输入，必填项不能为空且长度不能超过 '+limit)
 return value.trim()
}
const hash=(value:unknown)=>createHash('sha256').update(JSON.stringify(value)).digest('hex')
const now=()=>new Date().toISOString()
const makeId=()=> 'fb_'+randomBytes(12).toString('hex')

function picture(input:unknown){
 if(!input)return null
 const data=field(input,2800000)
 const match=/^data:image\/(png|jpeg|webp);base64,([A-Za-z0-9+/]+={0,2})$/.exec(data)
 if(!match)throw new InputError('请选择 PNG、JPEG 或 WebP 图片')
 const bytes=Buffer.from(match[2],'base64')
 const signature=bytes.subarray(0,12).toString('hex')
 if(bytes.length>2*1024*1024||bytes.toString('base64')!==match[2]||
   !({png:/^89504e470d0a1a0a/,jpeg:/^ffd8ff/,webp:/^52494646........57454250/}[match[1]]!.test(signature)))
  throw new InputError('图片格式错误或超过 2 MiB')
 return data
}

// One trusted workspace owner. A project and its immutable revision are bound on creation.
export function tickets(db:Database,catalog){
 db.exec(`
 CREATE TABLE IF NOT EXISTS tickets(
  id TEXT PRIMARY KEY, source_key TEXT NOT NULL UNIQUE, digest TEXT NOT NULL,
  kind TEXT NOT NULL, title TEXT NOT NULL, message TEXT NOT NULL,
  created TEXT NOT NULL, context TEXT NOT NULL
 );
 CREATE TABLE IF NOT EXISTS messages(
  ticket TEXT NOT NULL REFERENCES tickets(id), request_key TEXT NOT NULL,
  author TEXT NOT NULL, body TEXT NOT NULL, created TEXT NOT NULL, picture TEXT,
  PRIMARY KEY(ticket,request_key)
 );`)
 const get=(id:string)=>{
  const row=db.query('SELECT id,title,message,kind,created,context FROM tickets WHERE id=?').get(id) as any
  return row&&{id,title:row.title,message:row.message,kind:row.kind,createdAt:row.created,extra:JSON.parse(row.context)}
 }
 function append(id:string,key:string,author:string,body:string,image:string|null=null,at=now()){
  if(!get(id))throw new InputError('工单不存在',404)
  const old=db.query('SELECT author,body,picture FROM messages WHERE ticket=? AND request_key=?').get(id,key) as any
  if(old){
   if(old.author!==author||old.body!==body||old.picture!==image)throw new InputError('重复提交的内容不一致',409)
   return false
  }
  db.run('INSERT INTO messages VALUES(?,?,?,?,?,?)',[id,key,author,body,at,image])
  return true
 }
 const create=db.transaction((input,source='form')=>{
  const key=source+'/'+field(input.clientMessageId,160)
  const title=field(input.title,200),message=field(input.message,10000)
  const kind=input.kind??'requirement'
  if(!['requirement','feedback'].includes(kind))throw new InputError('工单类型无效')
  const meta=input.context?.extra||{}
  const extra:any={}
  for(const name of ['projectKey','capability','revision','page','selection']){
   if(meta[name])extra[name]=field(meta[name],name==='selection'?350:80)
  }
  if(meta.projectVersion!=null){
   const version=Number(meta.projectVersion)
   if(!extra.projectKey||!Number.isSafeInteger(version)||version<1)throw new InputError('设计版本无效')
   extra.projectVersion=version
  }
  const image=picture(input.image)
  const digest=hash([kind,title,message,extra,image])
  const prior=db.query('SELECT id,digest FROM tickets WHERE source_key=?').get(key) as any
  if(prior){
   if(prior.digest!==digest)throw new InputError('重复提交的内容不一致',409)
   return get(prior.id)
  }
  if(extra.projectKey){
   const design=catalog.get(extra.projectKey,extra.projectVersion)
   if(!design)throw new InputError('项目或设计版本不存在',409)
   extra.projectVersion=design.version
  }
  const id=makeId(),at=now()
  db.run('INSERT INTO tickets VALUES(?,?,?,?,?,?,?,?)',[id,key,digest,kind,title,message,at,JSON.stringify(extra)])
  append(id,'opening','提交人',message,image,at)
  return get(id)
 })
 const list=()=>db.query('SELECT id,title,substr(message,1,160) AS messagePreview,kind,created AS createdAt FROM tickets ORDER BY rowid DESC').all() as any[]
 function detail(id:string){
  const item=get(id)
  if(!item)throw new InputError('工单不存在',404)
  const messages=db.query('SELECT rowid AS seq,author,body,created AS at,picture IS NOT NULL AS attached FROM messages WHERE ticket=? ORDER BY rowid').all(id)
  return {...item,messages}
 }
 async function handle(request:Request,path:string){
  const match=/^\/v1\/me\/feedback\/(fb_[a-z0-9_]+)(?:\/(messages|images\/(\d+)))?$/.exec(path)
  try{
   if(request.method==='GET'){
    if(path==='/v1/me/feedback')return Response.json({items:list()})
    if(match&&!match[2])return Response.json(detail(match[1]))
    if(match?.[3]){
     const row=db.query('SELECT picture FROM messages WHERE ticket=? AND rowid=?').get(match[1],Number(match[3])) as any
     if(row?.picture){
      const [header,data]=row.picture.split(',')
      return new Response(Buffer.from(data,'base64'),{headers:{'Content-Type':header.slice(5,-7),'X-Content-Type-Options':'nosniff','Cache-Control':'no-store'}})
     }
    }
   }
   if(request.method==='POST'&&(path==='/v1/feedback'||match?.[2]==='messages')){
    if(request.headers.get('content-type')?.split(';')[0]!=='application/json')throw new InputError('需要 JSON',415)
    const input=await request.json().catch(()=>null)
    if(!input||typeof input!=='object'||(input.appId&&input.appId!=='uwork4'))throw new InputError('请求格式无效')
    if(!match)return Response.json({id:create(input).id},{status:201})
    append(match[1],'reply/'+field(input.clientMessageId,160),'提交人',field(input.message,10000),picture(input.image))
    return Response.json(detail(match[1]))
   }
   throw new InputError('找不到记录',404)
  }catch(err){
   if(err instanceof InputError)return Response.json({error:err.message},{status:err.status})
   throw err
  }
 }
 return {get,create,list,append,handle}
}
