import {test,expect} from 'bun:test'
import {mkdirSync,mkdtempSync,rmSync,symlinkSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {localServer} from '../local'
import {settings,dashboardSettings} from '../src/config/settings.mjs'

test('知识库默认关闭，按需访问，拒绝跨站和目录外笔记',async()=>{
 const dir=mkdtempSync(join(tmpdir(),'knowledge-'))
 const root=join(dir,'notes')
 let server=localServer(dir,0)
 const request=(path?,origin=server.url.origin)=>fetch(new URL('/knowledge',server.url),{
  method:'POST',headers:{Origin:origin,'Content-Type':'application/json'},body:JSON.stringify({path})
 })
 try{
  expect(await (await request()).json()).toEqual({enabled:false})
  await server.close()
  mkdirSync(root)
  writeFileSync(join(dir,'workbench.json'),JSON.stringify({knowledgeDir:root,vaultName:'Test & QA',dispatchFile:join(dir,'private.json')}))
  server=localServer(dir,0)
  expect((await (await request()).json()).paths).toEqual([])
  const name='项目/设计 #01.md'
  mkdirSync(join(root,'项目'))
  writeFileSync(join(root,name),'<script>ignored</script>')
  writeFileSync(join(dir,'outside.md'),'outside')
  writeFileSync(join(root,'.private.md'),'hidden')
  writeFileSync(join(root,'large.md'),Buffer.alloc(1024*1024+1))
  symlinkSync(join(dir,'outside.md'),join(root,'link.md'))
  symlinkSync(dir,join(root,'alias'))
  expect(await (await request()).json()).toEqual({enabled:true,paths:['large.md',name],vaultName:'Test & QA',truncated:false})
  expect(await (await request(name)).json()).toEqual({path:name,text:'<script>ignored</script>'})
  expect((await request(name,'https://example.org')).status).toBe(403)
  expect((await request('large.md')).status).toBe(413)
  for(const path of ['../outside.md','link.md','alias/outside.md','.private.md','/outside.md','workbench.json','invalid.md\0']){
   const response=await request(path)
   expect(response.status).toBe(404)
   expect(await response.text()).not.toContain(dir)
  }
 }finally{
  await server.close()
  rmSync(dir,{recursive:true,force:true})
 }
})

test('站点配置明确路径，工程快照支持环境变量覆盖',()=>{
 const dir=mkdtempSync(join(tmpdir(),'config-'))
 try{
  const file=join(dir,'workbench.json')
  writeFileSync(file,'{"knowledgeDir":"../private"}')
  expect(()=>settings(dir)).toThrow('绝对路径')
  const cfg={knowledgeDir:dir,backlog:join(dir,'sample.json'),vaultName:'notes',dispatchFile:join(dir,'commands.json')}
  writeFileSync(file,JSON.stringify(cfg))
  expect(settings(dir)).toEqual(cfg)
  expect(dashboardSettings({UWORK_VAULT_NAME:'new'},cfg)).toEqual({vault:dir,backlog:cfg.backlog,codeHost:'',vaultName:'new'})
  expect(()=>dashboardSettings({UWORK_CODE_HOST:'https://a:b@example.org'},cfg)).toThrow('站点根地址')
 }finally{rmSync(dir,{recursive:true,force:true})}
})
