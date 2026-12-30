import {readFileSync} from 'node:fs'
// Run only on a fresh isolated Compose project. No external model or repository.
import {execFileSync} from 'node:child_process'
import assert from 'node:assert/strict'
const {PORT,GITEA_PORT,COMPOSE_PROJECT_NAME}=process.env
assert.match(COMPOSE_PROJECT_NAME||'',/^uw13[a-z0-9]+$/)
assert.ok(PORT&&GITEA_PORT)
const base='http://127.0.0.1:'+PORT
const compose=(...args)=>execFileSync('docker',['compose',...args],{encoding:'utf8'}).trim()
const pass=compose('exec','-T','workbench','cat','/data/admin-password')
const gitPass=compose('exec','-T','gitea','cat','/var/lib/gitea/initial-password')
const auth='Basic '+Buffer.from('uwork:'+gitPass).toString('base64')
const git=async(path,data)=>{
 const res=await fetch('http://127.0.0.1:'+GITEA_PORT+'/api/v1/'+path,{method:data?'POST':'GET',
  headers:{Authorization:auth,'Content-Type':'application/json'},body:JSON.stringify(data),redirect:'error'})
 assert.ok(res.ok,path+' '+res.status)
 return res.json()
}
const login=async password=>fetch(base+'/login',{method:'POST',headers:{Origin:base},body:new URLSearchParams({password}),redirect:'manual'})
assert.equal((await fetch(base+'/bootstrap')).status,401)
assert.equal((await login('wrong')).status,401)
const session=await login(pass)
assert.equal(session.status,303)
const cookie=session.headers.get('set-cookie').split(';')[0]
const call=(path,data,origin=base)=>fetch(base+path,{method:data?'POST':'GET',
 headers:{Origin:origin,Cookie:cookie,'Content-Type':'application/json'},body:JSON.stringify(data),redirect:'manual'})
async function read(path,data){
 const res=await call(path,data)
 assert.ok(res.ok,path+' '+res.status)
 const text=await res.text()
 assert.ok(!text.includes(pass)&&!text.includes(gitPass))
 return JSON.parse(text)
}
assert.equal((await call('/inbox/board',{},'https://example.org')).status,403)
const repo='uwork/trial'
if(!process.argv.includes('--resume')){
 await git('user/repos',{name:'trial',private:true,auto_init:true,default_branch:'main'})
 await git('repos/'+repo+'/contents/fixture.txt',{content:'b2sK',message:'fixture',branch:'main',new_branch:'test'})
 const pr=await git('repos/'+repo+'/pulls',{base:'main',head:'test',title:'Smoke test'})
 assert.equal(pr.number,1)
 await read('/inbox/board',{action:'saveProject',key:'trial',repo,version:0,name:'Trial',target:'v1'})
 const {id}=await read('/inbox/v1/feedback',{clientMessageId:'trial-01',title:'Demo',message:'Draft',context:{extra:{projectKey:'trial'}}})
 await read('/inbox/board',{id,version:0,stage:'已排期',priority:'P1',milestone:'M0',note:'check',owner:'editor'})
}
const boot=await read('/bootstrap')
assert.ok(boot.gitea.some(r=>r.repo===repo))
const board=await read('/inbox/board')
assert.equal(board.items.length,1)
assert.equal(board.items[0].projectKey,'trial')
if(process.argv.includes('--dispatch')){
 const {head}=await git('repos/'+repo+'/pulls/1')
 const fixture=readFileSync(new URL('stack-fixture.mjs',import.meta.url),'utf8')
 compose('exec','-T','-d','-e','TEST_SHA='+head.sha,'workbench','bun','-e',fixture)
 compose('cp','examples/dispatch.hosted.json','workbench:/data/dispatch.json')
 const address='http://127.0.0.1:12999'
 const key=crypto.randomUUID()
 const model={action:'model',baseURL:address+'/v1',model:'test',apiKey:key}
 const configured=await read('/connections',model)
 assert.ok(!JSON.stringify(configured).includes(key))
 const draft=await read('/connections',{action:'draft',brief:'test'})
 assert.equal(draft.draft,'Preview: test')
 await read('/connections',{action:'loopforge',origin:address,name:'demo',password:key,workflowId:'review',projectId:'demo',sandboxProfileId:'dev'})
 const cli=action=>JSON.parse(compose('exec','-T','workbench','bun','dispatch.ts',action,board.items[0].id,'1'))
 assert.equal(cli('plan').adapter,'loopforge')
 const delivery=cli('run')
 assert.equal(delivery.head,head.sha)
 assert.equal(delivery.stage,'待验收')
 console.log('PASS model, LoopForge fixture, live Gitea PR, verified delivery')
}
if(process.argv.includes('--verified')||process.argv.includes('--dispatch')){
 const current=await read('/inbox/board')
 assert.equal(current.items[0].stage,'待验收')
 assert.equal((await read('/observations'))[0].tokens,203)
 assert.equal((await read('/connections')).model.configured,true)
 console.log('PASS MySQL read-back and usage')
}
assert.equal((await call('/logout',{})).status,303)
assert.equal((await call('/bootstrap')).status,401)
console.log('PASS session, origin guard, Gitea catalog, MySQL ticket, logout')
