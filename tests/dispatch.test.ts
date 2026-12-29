import {agentCatalog} from '../src/workspace/agents'
import {test,expect} from 'bun:test'
import {Database} from 'bun:sqlite'
import {createBoard} from '../src/board'
import {dispatch} from '../dispatch'
import {mkdtempSync,writeFileSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'

const head='b'.repeat(40)
const demo={repo:'example/workbench',origin:'https://git.example.org',provider:'github',
 executor:{command:process.execPath,cwd:process.cwd(),args:['-e',`
 const task=JSON.parse(await Bun.stdin.text())
 console.log(JSON.stringify({schema:'uwork4.result.v1',ref:task.ref,head:'${head}',number:7,
  agent:'test',agentVersion:'v2',tokens:178,summary:task.acceptance,session:'example-session',delivery:'ignored'}))
 `]}}
const config={'uwork4-console':demo}
test('Gitea dispatch verifies the PR head, not an archived OneDev ref',async()=>{
 const db=new Database(':memory:')
 try{
  const {id,send}=await setup(db)
  const site={...demo,provider:'gitea',origin:'https://code.example.org:6620/git',
   remote:'ssh://git@code.example.org:6621/example/workbench.git'}
  const invoke=(action,read)=>dispatch(db,{'uwork4-console':site},action,id,1,read)
  await expect(invoke('run',()=>head+'\trefs/onedev/pulls/7/head')).rejects.toThrow('远端提交不匹配')
  const result=await invoke('resume',(url,ref)=>{
   expect(url).toBe(site.remote)
   expect(ref).toBe('refs/pull/7/head')
   return head+'\t'+ref
  })
  expect(result.stage).toBe('待验收')
  const item=(await send('board')).items[0]
  expect(item.runs[0].review.provider).toBe('gitea')
  expect(item.runs[0].delivery).toBe(site.origin+'/example/workbench/pulls/7')
 }finally{db.close()}
})
const match=(_,ref)=>head+'\t'+ref
async function setup(db){
 const board=createBoard(db,{agents:agentCatalog(db)})
 async function send(path,body?){
  const res=await board(new Request('http://localhost/'+path,{method:body?'POST':'GET',
   headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}))
  return res.json()
 }
 const {id}=await send('v1/feedback',{clientMessageId:'new',title:'交付测试',message:'验收输入'})
 const fields={id,stage:'已排期',priority:'P1',milestone:'M0',note:'检查图表',owner:'tester'}
 await send('board',{...fields,version:0})
 return {id,fields,send}
}

test('远端暂不可用时保存结果，防重复派发，绑定配置并恢复到待验收',async()=>{
 const db=new Database(':memory:')
 try{
  const {id,send}=await setup(db)
  const invoke=(action,read=match,bindings=config)=>dispatch(db,bindings,action,id,1,read)
  expect((await invoke('plan')).designVersion).toBe(1)
  await expect(invoke('run',()=>'' )).rejects.toThrow('远端提交不匹配')
  await expect(invoke('run')).rejects.toThrow('已派发')
  await expect(invoke('resume',match,{'uwork4-console':{...demo,provider:'gitlab'}})).rejects.toThrow('配置已变化')
  expect((await send('board')).items[0].version).toBe(1)
  expect((await invoke('resume')).stage).toBe('待验收')
  await expect(invoke('resume')).rejects.toThrow()
  const t=(await send('board')).items[0]
  expect(t.runs[0].delivery).toBe('https://git.example.org/example/workbench/pull/7')
  expect(t.runs[0].review.head).toBe(head)
  expect(t.runs[0].summary).toBe('检查图表')
  expect(t.runs[0].tokens).toBe(178)
  expect(JSON.stringify(t)).not.toContain('example-session')
  expect(JSON.stringify(db.query('SELECT * FROM local_dispatches').all())).not.toContain('example-session')
 }finally{db.close()}
})

test('OneDev 只读核对可恢复，区分预合并与主线 CI，回执不保存凭据',async()=>{
 const db=new Database(':memory:')
 const dir=mkdtempSync(join(tmpdir(),'one-check-'))
 const credentialsFile=join(dir,'account')
 writeFileSync(credentialsFile,JSON.stringify({name:'demo',password:'fake-password'}))
 const preview='c'.repeat(40),main='d'.repeat(40)
 let merged=false,approved=false,passed=false
 const calls=[]
 const server=Bun.serve({hostname:'127.0.0.1',port:0,fetch(req){
  calls.push(req.method)
  const path=new URL(req.url).pathname.slice('/~api/'.length)
  if(req.headers.get('authorization')!=='Basic '+btoa('demo:fake-password'))return new Response(null,{status:401})
  const common={projectId:81,jobName:'build'}
  const data={
   projects:[{id:81}],
   pulls:[{id:41,number:7,sourceProjectId:81,targetProjectId:81,targetBranch:'main',
    buildCommitHash:preview,status:merged?'MERGED':'OPEN'}],
   'pulls/41/updates':[{id:1,headCommitHash:head}],
   'pulls/41/reviews':[{status:approved?'APPROVED':'PENDING'}],
   'pulls/41/merge-preview':{headCommitHash:head,targetHeadCommitHash:'a'.repeat(40),mergeCommitHash:merged?main:preview},
   builds:[{...common,number:1,requestId:41,refName:'refs/pulls/7/merge',commitHash:preview,status:'SUCCESSFUL'},
    {...common,number:2,requestId:null,refName:'refs/heads/main',commitHash:main,status:passed?'SUCCESSFUL':'RUNNING'}]
  }
  return Response.json(data[path]??null)
 }})
 try{
  const {id,send}=await setup(db)
  const bindings={'uwork4-console':{...demo,provider:'onedev',origin:server.url.origin,
   remote:'ssh://git@127.0.0.1:6611/example/workbench',
   oneDevCheck:{projectId:81,branch:'main',ci:'build',credentialsFile}}}
  const invoke=action=>dispatch(db,bindings,action,id,1,match)
  await invoke('plan')
  expect(calls.length).toBe(0)
  await expect(invoke('run')).rejects.toThrow('审阅意见')
  merged=true
  approved=true
  await expect(invoke('resume')).rejects.toThrow('主线 CI')
  await expect(invoke('run')).rejects.toThrow('已派发')
  passed=true
  const result=await invoke('resume')
  expect(result.oneDev).toEqual({status:'MERGED',build:2,commit:main,approvals:1})
  const ticket=(await send('board')).items[0]
  expect(ticket.runs[0].review.oneDev).toEqual(result.oneDev)
  expect(JSON.stringify(ticket)).not.toContain('fake-password')
  expect(JSON.stringify(ticket)).not.toContain(credentialsFile)
  expect(calls.every(m=>m==='GET')).toBe(true)
 }finally{server.stop(true);db.close();rmSync(dir,{recursive:true,force:true})}
})

test('设计仓库错配与过期任务拒绝入账，普通手动回执不能自报验证',async()=>{
 const db=new Database(':memory:')
 try{
  const {id,send,fields}=await setup(db)
  await expect(dispatch(db,{'uwork4-console':{...demo,repo:'example/other'}},'run',id,1,match)).rejects.toThrow('仓库')
  await expect(dispatch(db,config,'run',id,1,(_,ref)=>{
   const prev=db.query('SELECT data FROM events WHERE id=? AND version=1').get(id) as any
   db.run('INSERT INTO events VALUES(?,?,?)',[id,2,JSON.stringify({...JSON.parse(prev.data),version:2,note:'已更新'})])
   return match('',ref)
  })).rejects.toThrow('核对设计版本')
  const task=await send('board',{action:'exportTask',id,version:2})
  await send('board',{...fields,action:'importReceipt',version:2,verified:{provider:'github'},receipt:{
   schema:'uwork4.receipt.v1',ref:task.ref,summary:'已交付',agent:'demo',agentVersion:'v1',
   delivery:'https://example.org/demo',review:{provider:'github',head}
  }})
  expect((await send('board')).items[0].runs[0].review).toBeUndefined()
 }finally{db.close()}
})

test('执行器异常退出不重发，不生成交付记录，网页不能派发',async()=>{
 const db=new Database(':memory:')
 try{
  const {id,send}=await setup(db)
  const bindings={'uwork4-console':{...demo,executor:{...demo.executor,args:['-e','process.exit(9)']}}}
  expect((await send('board',{action:'run',id,version:1})).error).toBeTruthy()
  await expect(dispatch(db,bindings,'run',id,1,match)).rejects.toThrow('执行器失败')
  await expect(dispatch(db,bindings,'run',id,1,match)).rejects.toThrow('已派发')
  await expect(dispatch(db,bindings,'resume',id,1,match)).rejects.toThrow('没有可恢复')
  expect((await send('board')).items[0].stage).toBe('已排期')
 }finally{db.close()}
})

const definition={action:'saveAgent',key:'reviewer',name:'审查',role:'验收',executor:'review',prompt:'逐条检查',version:0}

test('版本冲突、工具引用、历史恢复与手动回执绑定',async()=>{
 const db=new Database(':memory:')
 try{
  const {send,fields,id}=await setup(db)
  const save=(patch={})=>send('board',{...definition,...patch})
  for(const patch of [{executor:'../exec'},{skills:['skill']},{tools:head,mcp:['../mcp']},{tools:head,skills:['a','a']}])
   expect((await save(patch)).error).toBeTruthy()
  const v1=await save({command:'ignored'})
  expect(v1.command).toBeUndefined()
  expect((await save()).error).toContain('刷新')
  expect((await save({version:1})).error).toContain('相同')
  const bind=agentRef=>send('board',{...fields,version:1,agentRef})
  for(const ref of ['reviewer@2','reviewer@01',null])expect((await bind(ref)).error).toBeTruthy()
  expect((await bind('reviewer@1')).agentRef).toBe('reviewer@1')
  const task=()=>send('board',{action:'exportTask',version:2,id})
  const original=await task()
  expect(original.agent).toEqual(v1)
  await save({version:1,prompt:'新提示词'})
  const restored=await save({version:2})
  expect(restored.digest).toBe(v1.digest)
  expect(restored.version).toBe(3)
  expect((await send('board',{action:'readAgents'})).map(a=>a.version)).toEqual([3,2,1])
  expect((await task()).ref).toBe(original.ref)
  const receipt=agentDigest=>send('board',{action:'importReceipt',version:2,id,receipt:{
   schema:'uwork4.receipt.v1',ref:original.ref,agentDigest,agent:'example',agentVersion:'2',
   delivery:'https://example.org/demo',summary:'已交付'}})
  expect((await receipt('bad')).error).toContain('指纹')
  expect((await receipt(v1.digest)).stage).toBe('待验收')
  expect((await send('board',{...fields,version:3,agentRef:'reviewer@2'})).error).toContain('不能更换')
 }finally{db.close()}
})

test('显式选择执行器，不回退，保留指定版本和回报身份',async()=>{
 const db=new Database(':memory:')
 try{
  const {send,fields,id}=await setup(db)
  const v1=await send('board',definition)
  await send('board',{...fields,version:1,agentRef:'reviewer@1'})
  const invoke=(bindings,action='run')=>dispatch(db,bindings,action,id,2,match)
  await expect(invoke(config)).rejects.toThrow('指定执行器')
  const review={...demo.executor,args:['-e',demo.executor.args[1].replace('ref:task.ref','ref:task.ref,agentDigest:task.agent.digest')]}
  const bindings={'uwork4-console':{...demo,executors:{review}}}
  expect((await invoke(bindings,'plan')).agentDigest).toBe(v1.digest)
  expect((await invoke(bindings)).stage).toBe('待验收')
  expect((await send('board')).items[0].runs[0]).toMatchObject({
   agentRef:'reviewer@1',agentDigest:v1.digest,executor:'review',profile:'test',revision:'v2',tokens:178})
 }finally{db.close()}
})

test('工具版本冲突和工具仓库缺失均在派发前拒绝',async()=>{
 const db=new Database(':memory:')
 try{
  const {send,fields,id}=await setup(db)
  await send('board',{...definition,skills:['audit'],mcp:['search'],tools:head})
  const project=(await send('board')).projects[0]
  await send('board',{...project,action:'saveProject',tools:'a'.repeat(40)})
  const update={...fields,version:1,agentRef:'reviewer@1'}
  expect((await send('board',{...update,projectVersion:2})).error).toContain('工具提交')
  expect((await send('board',update)).version).toBe(2)
  await expect(dispatch(db,{'uwork4-console':{...demo,executors:{review:demo.executor}}},'run',id,2,match)).rejects.toThrow('toolsDir')
 }finally{db.close()}
})
