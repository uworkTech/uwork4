import {readFileSync} from 'node:fs'
import {giteaRepo} from '../config/gitea.mjs'

export function bundledOrigin(){
 const port=Number(process.env.UWORK_GITEA_PORT)
 if(!Number.isInteger(port)||port<1||port>65535)throw Error('Missing Gitea port')
 return 'http://localhost:'+port
}
export async function catalog(){
 const origin=bundledOrigin()
 const token=readFileSync('/binding/token','utf8').trim()
 const entries=[]
 for(let page=1;page<=100;page++){
  const res=await fetch('http://gitea:3000/api/v1/user/repos?limit=30&page='+page,{
   headers:{Authorization:'token '+token},redirect:'error',signal:AbortSignal.timeout(5000)})
  if(!res.ok)throw Error('Gitea unavailable')
  const rows=await res.json()
  for(const row of rows){
   const repo=giteaRepo(row.full_name),url=origin+'/'+repo
   entries.push({repo,url,remote:url+'.git'})
  }
  if(rows.length<30)return entries
 }
 throw Error('Too many repositories')
}
