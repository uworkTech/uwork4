import {randomBytes,timingSafeEqual} from 'node:crypto'
import {readFileSync} from 'node:fs'
import {join} from 'node:path'

export function sessions(dir:string,port:number){
  const password=Buffer.from(readFileSync(join(dir,'admin-password'),'utf8').trim())
  if(password.length<24)throw Error('Missing administrator password')
  const name='uw_session_'+port, active=new Map<string,number>()
  const headers={'Cache-Control':'no-store','Content-Security-Policy':"default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'; form-action 'self'"}
  const login=(failed=false)=>new Response(`<!doctype html><meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1"><title>uwork4 · Sign in</title>
  <style>body{background:#f4f6f7;color:#182b30;font:16px/1.6 system-ui;margin:0}form{margin:12vh auto;padding:32px;background:white;border-radius:20px;max-width:min(360px,75vw)}h1{color:#087961}input,button{box-sizing:border-box;width:100%;padding:12px;border:1px solid #ccc;border-radius:8px;margin:10px 0;font:inherit}button{background:#087961;color:white;cursor:pointer}small{display:block;color:#54696b}strong{color:#9e342b}</style>
  <form method="post" action="/login"><h1>uwork4</h1><label>管理员密码 · Admin password
  <input type="password" name="password" required autofocus maxlength="128" autocomplete="current-password"></label>
  ${failed?'<strong>密码错误 · Invalid password</strong>':''}
  <button>登录 · Sign in</button><small>在部署主机查看 · On the Docker host:</small><code>docker compose exec workbench cat /data/admin-password</code></form>`,
  {headers:{...headers,'Content-Type':'text/html; charset=utf-8'},status:failed?401:200})
  const redirect=(token='')=>new Response(null,{status:303,headers:{...headers,Location:'/',
    'Set-Cookie':name+'='+token+'; Path=/; HttpOnly; SameSite=Strict; Max-Age='+(token?28800:0)}})
  let failures=0,windowStart=Date.now()
  return async(req:Request)=>{
    const path=new URL(req.url).pathname
    for(const [id,end] of active)if(end<=Date.now())active.delete(id)
    const cookie=req.headers.get('cookie')?.split(/;\s*/).find(x=>x.startsWith(name+'='))?.slice(name.length+1)
    if(path==='/login'&&req.method==='POST'){
      if(Date.now()-windowStart>60000){failures=0;windowStart=Date.now()}
      if(++failures>12)return new Response('Try again later',{status:429,headers})
      if(!req.headers.get('content-type')?.startsWith('application/x-www-form-urlencoded'))return login(true)
      const supplied=Buffer.from(new URLSearchParams(await req.text()).get('password')||'')
      if(password.length!==supplied.length||!timingSafeEqual(password,supplied))return login(true)
      failures=0
      const token=randomBytes(32).toString('hex')
      if(active.size>=32)active.delete(active.keys().next().value!)
      active.set(token,Date.now()+28800000)
      return redirect(token)
    }
    if(path==='/logout'&&req.method==='POST'){
      if(cookie)active.delete(cookie)
      return redirect()
    }
    if(cookie&&active.has(cookie))return null
    if(req.method==='GET'&&path==='/')return login()
    return new Response('Sign in required',{status:401,headers})
  }
}
