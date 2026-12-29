import { test, expect, afterEach } from 'bun:test'
import { execFileSync, spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readlinkSync, rmSync, symlinkSync, writeFileSync, cpSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { tmpdir } from 'node:os'
import { Database } from 'bun:sqlite'
import { inspectProject } from '../src/bootstrap/inspect'
import { initialize } from '../src/bootstrap/init'
import { doctor } from '../src/bootstrap/doctor'
import { guardWorkspace } from '../src/config/activity'
import { localServer } from '../local'

const scratch:string[]=[]
function temp() {
  const dir=mkdtempSync(join(tmpdir(),'bootstrap-'))
  scratch.push(dir)
  return dir
}
afterEach(()=>{ for (const dir of scratch.splice(0)) rmSync(dir,{recursive:true,force:true}) })

function fixture() {
  const path=temp()
  const git=(...args:string[])=>execFileSync('git',['-C',path,...args],{stdio:'pipe'})
  git('init','-q','--template=')
  git('remote','add','origin','https://user:DO-NOT-EXPORT@example.org/demo/atlas.git')
  mkdirSync(join(path,'web'))
  writeFileSync(join(path,'web/app.ts'),'')
  writeFileSync(join(path,'package.json'),JSON.stringify({
    dependencies:{vue:'3'},scripts:{test:'DO-NOT-EXPORT'}, private:true
  }))
  writeFileSync(join(path,'compose.yaml'),'')
  writeFileSync(join(path,'.env'),'DO-NOT-EXPORT')
  symlinkSync('../.env',join(path,'web/package.json'))
  git('add','.')
  git('-c','user.name=Test','-c','user.email=test@example.org','-c','commit.gpgsign=false','commit','-qm','fixture')
  return path
}

test('inspection uses committed, regular files and never exports credentials or commands',()=>{
  const path=fixture()
  writeFileSync(join(path,'package.json'),'{}')
  const result=inspectProject(join(path,'web'))
  expect(result.project.repo).toBe('demo/atlas')
  expect(result.stack).toContain('TypeScript')
  expect(result.graph.nodes[0].name).toBe('web')
  expect(result.dependencies).toEqual(['vue'])
  expect(result.commands).toContain('test')
  expect(result.deployment).toBe('Docker Compose')
  expect(JSON.stringify(result)).not.toContain('DO-NOT-EXPORT')
  expect(()=>inspectProject(temp())).toThrow('checkout')
})

test('import edges require committed files in distinct modules and survive graph persistence',async()=>{
  const path=fixture(), dir=temp()
  mkdirSync(join(path,'src/core'),{recursive:true})
  writeFileSync(join(path,'src/core/index.ts'),'export const n = 1')
  writeFileSync(join(path,'web/helper.ts'),'export const n = 2')
  writeFileSync(join(path,'web/app.ts'),[
    "import {n} from '../src/core'",
    "import '../src/core/index.ts'",
    "import './helper'",
    "import '../src/missing'",
    "throw Error('must never execute project code')"
  ].join('\n'))
  mkdirSync(join(path,'src/linked'))
  symlinkSync('../core/index.ts',join(path,'src/linked/index.ts'))
  execFileSync('git',['-C',path,'add','.'])
  execFileSync('git',['-C',path,'-c','user.name=Test','-c','user.email=test@example.org',
    '-c','commit.gpgsign=false','commit','-qm','imports'])
  writeFileSync(join(path,'web/app.ts'),'')
  const profile=inspectProject(path)
  expect(profile.modules).toEqual(['core','web'])
  expect(profile.coverage).toEqual({parsed:3,total:3})
  expect(profile.graph.edges).toEqual([{from:'module-1',to:'module-0',label:'import',stage:'now'}])
  await initialize(dir,profile)
  const db=new Database(join(dir,'workbench.sqlite'),{readonly:true})
  try {
    const graph=db.query('SELECT body FROM topology_versions').values()[0][0]
    expect(JSON.parse(String(graph)).edges).toEqual(profile.graph.edges)
  } finally { db.close() }
})

test('repeat onboarding preserves the order, graph, agent and first export across restarts',async()=>{
  const dir=temp(), profile=inspectProject(fixture()), options={agent:'reviewer',model:'test'}
  const first=await initialize(dir,profile,options) as any
  const again=await initialize(dir,profile,options) as any
  expect(first.exported).toBe(true)
  expect(first.created).toBe(true)
  expect(again).toEqual({...first,created:false})
  expect(first.agent).toBe('atlas@1')
  await expect(initialize(dir,profile,{agent:'other'})).rejects.toThrow('differ')
  await expect(initialize(dir,inspectProject(fixture()),options)).rejects.toThrow('conflict')
  const app=localServer(dir,0)
  try {
    const status=await (await fetch(new URL('/bootstrap',app.url))).json()
    expect(status.ready).toBe(true)
    expect(status.projects).toHaveLength(1)
    expect(JSON.stringify(status)).not.toContain(profile.root)
    const board=await (await fetch(new URL('/inbox/board',app.url))).json()
    expect(board.items).toHaveLength(1)
    expect(board.items[0].id).toBe(first.ticket)
    expect(board.agents).toHaveLength(1)
    expect((await fetch(new URL('/bootstrap',app.url),{method:'POST',headers:{Origin:app.url.origin}})).status).toBe(404)
  } finally { await app.close() }
  const db=new Database(join(dir,'workbench.sqlite'),{readonly:true})
  try { expect(db.query('SELECT count(*) FROM topology_versions').values()[0][0]).toBe(1) }
  finally { db.close() }
  expect(doctor(dir).checks.find(c=>c.name.includes('executor'))?.state).toBe('todo')
})

test('invalid bindings roll back the registration; a second project never changes the first',async()=>{
  const dir=temp(), profile=inspectProject(fixture())
  await expect(initialize(dir,profile,{agent:'bad/value'})).rejects.toThrow()
  const first=await initialize(dir,profile)
  const other=inspectProject(fixture(),{repo:'sample/blog'})
  await initialize(dir,other,{agent:'author'})
  expect(await initialize(dir,profile)).toEqual({...first,created:false})
  expect(doctor(dir).checks.filter(c=>c.name.includes('first order'))).toHaveLength(2)
  writeFileSync(join(dir,'dispatch.json'),'not JSON')
  expect(doctor(dir).ok).toBe(false)
  expect(doctor(dir).ready).toBe(false)
})

test('doctor is read-only on a missing workspace, and site data is never adopted',async()=>{
  const dir=temp()
  expect(doctor(dir).ok).toBe(false)
  writeFileSync(join(dir,'projects.sqlite'),'')
  await expect(initialize(dir)).rejects.toThrow('separate')
  expect(existsSync(join(dir,'workbench.sqlite'))).toBe(false)
})

test('user installation is repeatable and guards active workspaces, backups and rollback',()=>{
  const home=temp(), dir=join(home,'data'), root=join(import.meta.dir,'..')
  const cli=join(home,'.local/bin/uwork4')
  const current=join(home,'.local/share/uwork4/current')
  function run(bin:string, args:string[], expected=0) {
    const proc=spawnSync(bin,[...args,'--json'],{encoding:'utf8',cwd:home,timeout:25000,
      env:{HOME:home,UWORK_DATA:dir,PATH:dirname(process.execPath)+':'+process.env.PATH}})
    expect(proc.status,proc.stderr+proc.stdout).toBe(expected)
    return JSON.parse(proc.stdout)
  }
  expect(run(join(root,'start.command'),['install']).changed).toBe(true)
  const first=readlinkSync(current)
  expect(run(cli,['install']).changed).toBe(false)
  run(cli,['setup','--path',fixture()])
  const release=guardWorkspace(dir)
  try { expect(run(cli,['upgrade','--from',root],1).error).toContain('busy') }
  finally { release() }
  const broken=temp()
  for (const file of ['src','web','docs','examples','tests','local.ts','dispatch.ts','package.json','start.command','compose.yaml','README.md','README.zh-CN.md','LICENSE','CHANGELOG.md','SECURITY.md','CONTRIBUTING.md']) {
    cpSync(join(root,file),join(broken,file),{recursive:true})
  }
  writeFileSync(join(broken,'src/server/workbench.ts'),'throw Error("broken")')
  expect(run(cli,['upgrade','--from',broken],1).error).toContain('health')
  expect(readlinkSync(current)).toBe(first)
  const upgrade=run(cli,['upgrade','--from',root])
  expect(readlinkSync(current)).not.toBe(first)
  expect(doctor(join(upgrade.backup,'workspace')).ok).toBe(true)
  run(cli,['rollback'])
  expect(readlinkSync(current)).toBe(first)
  expect(run(cli,['doctor']).ok).toBe(true)
},30000)
