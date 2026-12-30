// Each client owns a session. Never replay a mutation on a transport error.
export function loopforgeApi(origin,credentials,send=fetch){
 const url=new URL(origin)
 if(url.origin!==origin||!['https:','http:'].includes(url.protocol))throw Error('LoopForge 根地址无效')
 let cookie
 async function request(path,body,method){
  const res=await send(origin+'/api/'+path,{method,redirect:'error',signal:AbortSignal.timeout(30000),
   headers:{Origin:origin,'Content-Type':'application/json',...(cookie?{Cookie:cookie}:{})},
   body:body===undefined?undefined:JSON.stringify(body)})
  if(res.status===401)cookie=null
  if(!res.ok)throw Object.assign(Error('LoopForge 请求失败 HTTP '+res.status),{status:res.status})
  return res
 }
 return async function api(path,body,method=body?'PUT':'GET',binary=false){
  if(!cookie){
   const login=await request('auth/password',credentials(),'POST')
   cookie=login.headers.get('set-cookie')?.split(';')[0]
   if(!cookie)throw Error('LoopForge 登录未返回会话')
  }
  const response=await request(path,body,method)
  if(binary)return Buffer.from(await response.arrayBuffer())
  return path.includes('/artifacts/')?response.text():response.json()
 }
}
