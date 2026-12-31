import test from 'node:test'
import assert from 'node:assert/strict'
import {existsSync,readFileSync} from 'node:fs'
import vm from 'node:vm'
import {dirname,resolve} from 'node:path'
import {fileURLToPath} from 'node:url'

const root=fileURLToPath(new URL('../',import.meta.url))
const read=path=>readFileSync(resolve(root,path),'utf8')
const web=path=>read('web/'+path)
const han=/\p{Script=Han}/u

test('release pages keep language, launch commands, local links and screenshots paired',()=>{
 const commands=md=>[...md.matchAll(/```sh\n([\s\S]+?)```/g)].map(m=>m[1])
 const en=read('README.md'),cn=read('README.zh-CN.md')
 const guide=read('docs/GUIDE.md'),zh=read('docs/GUIDE.zh-CN.md')
 const version=JSON.parse(read('package.json')).version
 const image='docker.io/uworktech/uwork4:'+version
 const hosted='UWORK_IMAGE='+image+' docker compose up -d --wait\ndocker compose exec workbench cat /data/admin-password\n'
 assert.deepEqual(commands(en),[hosted,'./start.command\n','bun run test\nbun start\n'])
 assert.ok(read('compose.yaml').includes('${UWORK_IMAGE:-'+image+'}'))
 assert.deepEqual(commands(en),commands(cn))
 assert.deepEqual(commands(guide),commands(zh))
 for(const s of [en,guide])assert.doesNotMatch(s.replace('[简体中文]',''),han)
 assert.match(en,/\[简体中文\]\(README.zh-CN.md\)/)
 assert.match(cn,/\[English\]\(README.md\)/)
 assert.match(cn,/快速开始/)
 assert.match(en,/\[Quick start\]\(#quick-start\)/)
 assert.match(en,/^## Quick start$/m)
 assert.match(cn,/^## 快速开始$/m)
 for(const [text,lang] of [[en,'en'],[cn,'zh-CN']]){
  assert.ok(text.includes('https://hub.docker.com/r/uworktech/uwork4'))
  assert.ok(text.includes(version.replaceAll('-','--')))
  assert.ok(text.includes('](docs/assets/workbench-'+lang+'.png)'))
  assert.ok(text.includes('](LICENSE)'))
 }
 assert.ok(existsSync(resolve(root,'docs/assets/mark.svg')))
 assert.notDeepEqual(readFileSync(resolve(root,'docs/assets/workbench-en.png')),readFileSync(resolve(root,'docs/assets/workbench-zh-CN.png')))
 for(const file of ['README.md','README.zh-CN.md','docs/GUIDE.md','docs/GUIDE.zh-CN.md']){
  for(const [,path] of read(file).matchAll(/\]\(([^)#]+)(?:#[^)]*)?\)/g)){
   if(/^https?:/.test(path))continue
   assert.ok(existsSync(resolve(root,dirname(file),path)),file+': '+path)
  }
 }
})

function browser(lang,response={}){
 const els={'#refresh':{},'#keyword':{value:''},'#phase':{selectedIndex:0},'#mile':{selectedIndex:0},'#tickets':{},'#match-count':{},
  '#requests':{isConnected:true,querySelectorAll:()=>[]}}
 const sandbox=vm.createContext({window:{uworkLocal:true},navigator:{language:lang},URL,
  fetch:async()=>({ok:true,json:async()=>response}),
  location:{href:'http://127.0.0.1/',hash:''},document:{documentElement:{},querySelectorAll:()=>[],
   querySelector:()=>({getAttribute:()=>''}),addEventListener(){}},
  $:s=>els[s],heading:t=>t,escapeText:s=>String(s).replaceAll('<','&lt;')})
 vm.runInContext(['language.js','deploy.js','inbox.js','knowledge.js'].map(web).join('\n'),sandbox)
 return {sandbox,els}
}

test('browser language, overrides, graph controls and source labels have translations',()=>{
 const {sandbox:c}=browser('en-US')
 assert.equal(c.workbenchLanguage(null,'zh-Hans'),'zh-CN')
 assert.equal(c.workbenchLanguage('en','zh-CN'),'en')
 assert.equal(c.workbenchLanguage('zh-CN','en-US'),'zh-CN')
 assert.equal(c.workbenchLanguage('invalid','fr'),'en')
 assert.equal(c.workbenchText('请填写验收依据或阻塞原因'),'Enter acceptance evidence or a reason for blocking.')
 for(const file of ['deploy.js','inbox.js','knowledge.js','app.js']){
  for(const [,label] of web(file).matchAll(/(?:ui|graphText)\(["']([^"']+)["']\)/g))
   assert.doesNotMatch(c.workbenchText(label),han,file+': '+label)
 }
 assert.doesNotMatch(c.projectBoard()+c.projectEditor()+c.agentPicker([],{},false),han)
 assert.doesNotMatch(c.groupedArchitecture([{name:'Project'}],'layer',(_,s)=>s),han)
 assert.match(browser('zh-CN').sandbox.projectBoard(),/提需求/)
 const userProject={key:'atlas',name:'知识库',version:1,repo:'demo/atlas'}
 c.workbenchProjects([userProject])
 assert.equal(userProject.name,'知识库')
 assert.doesNotMatch(c.runSummary([{runs:[{run:'run-1',usd:0.02,role:'reviewer',sessions:['abc'],tokens:4}]}]),han)
})

test('localized order values remain stable and discussion text is never translated',async()=>{
 const stages=['待评估','已排期','开发中','待审批','待合并','待发布','待验收','已验收','暂缓','阻塞']
 const items=stages.map((stage,i)=>({stage,id:'fb_'+i,title:'<demo>',kind:'requirement',priority:'待定',milestone:'待排期',
  messagePreview:'Test',note:'Criteria',createdAt:'2026-01-01',history:[{stage,by:'看板',priority:'待定',milestone:'待排期',note:'Test'}]}))
 const {sandbox:c,els}=browser('en',{items,stages,total:items.length})
 await c.loadProjects()
 assert.equal(els['#requests'].textContent,undefined)
 const html=els['#tickets'].innerHTML
 assert.match(html,/value="已排期" selected>Scheduled</)
 assert.match(html,/data-phase="已验收">Accepted</)
 assert.match(html,/&lt;demo>/)
 assert.doesNotMatch(html.replace(/(?:value|data-phase)="[^"]*"/g,''),han)
 assert.equal(c.workbenchMessage({author:'提交人',body:'已排期'}),'已排期')
 assert.equal(c.workbenchMessage({author:'看板',body:'已排期 · P1 · 待排期\n已验收'}),'Scheduled · P1 · Unscheduled\n已验收')
})
