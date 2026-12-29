import {constants} from 'node:fs'
import {open,readdir,realpath} from 'node:fs/promises'
import {join} from 'node:path'

// Only expose Markdown files in an explicitly configured, trusted local directory.
export function knowledgeReader({knowledgeDir,vaultName}){
 return async (input)=>{
  if(!knowledgeDir)return Response.json({enabled:false})
  try{
   const root=await realpath(knowledgeDir)
   if(input?.path===undefined){
    const paths:string[]=[]
    let count=0,truncated=false
    async function scan(prefix:string,depth:number){
     const folder=join(root,prefix||'.')
     if(await realpath(folder)!==join(folder,'.'))return
     const entries=await readdir(folder,{withFileTypes:true})
     for(const entry of entries){
      const name=entry.name
      if(name.startsWith('.')||name.includes('\\')||entry.isSymbolicLink())continue
      if(++count>10000||paths.length>=2500){truncated=true;break}
      const path=prefix+name
      if(entry.isDirectory()){
       if(depth<12)await scan(path+'/',depth+1)
       else truncated=true
      }else if(entry.isFile()&&/\.md$/i.test(name))paths.push(path)
     }
    }
    await scan('',0)
    return Response.json({enabled:true,vaultName,paths:paths.sort(),truncated})
   }
   const path=input.path
   if(typeof path!=='string'||path.length>2048||!/^.+\.md$/i.test(path)||/[\\\0]/.test(path)||
      path.split('/').some(part=>!part||part.startsWith('.')))throw Error()
   const file=join(root,path)
   if(await realpath(file)!==file)throw Error()
   const fd=await open(file,constants.O_RDONLY|constants.O_NOFOLLOW|constants.O_NONBLOCK)
   try{
    const stat=await fd.stat()
    if(!stat.isFile())throw Error()
    if(stat.size>1024*1024)return Response.json({error:'笔记超过 1 MiB，请在本机编辑器查看'},{status:413})
    return Response.json({path,text:await fd.readFile('utf8')})
   }finally{await fd.close()}
  }catch{
   return Response.json({error:'无法读取笔记或目录，请检查知识库配置与相对路径'},{status:404})
  }
 }
}
