import { execFileSync } from 'node:child_process'
import { cpSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, readlinkSync,
  realpathSync, renameSync, rmSync, symlinkSync, unlinkSync } from 'node:fs'
import { basename, join, resolve } from 'node:path'
import { homedir } from 'node:os'
import { guardWorkspace } from '../config/activity'

const root=resolve(import.meta.dir,'../..')
const release=/^\d+\.\d+\.\d+$/

function buildVersion(path:string) {
  const pkg=JSON.parse(readFileSync(join(path,'package.json'),'utf8'))
  if (pkg.name!=='uwork4-local' || !release.test(pkg.version) || !existsSync(join(path,'src/bootstrap/cli.ts'))) {
    throw Error('Expected a Bootstrap-enabled uwork4 build.')
  }
  return pkg.version as string
}

function pointer(path:string) {
  if (!lstatSync(path,{throwIfNoEntry:false})) return
  return readlinkSync(path)
}

function activate(path:string, target:string) {
  const pending=path+'.'+crypto.randomUUID()
  symlinkSync(target,pending)
  renameSync(pending,path)
}

function verify(source:string, tmp:string) {
  // Start the candidate without user settings or a connection to a real project.
  const smoke=`
    import {localServer} from './src/server/workbench'
    const server=localServer(process.env.UWORK_DATA,0)
    try {
      for (const route of ['/health','/','/local.js','/style.css','/bootstrap','/inbox/board']) {
        const response=await fetch(new URL(route,server.url))
        if (!response.ok || !(await response.text())) throw Error(route)
      }
    } finally { await server.close() }
  `
  try {
    execFileSync(process.execPath,['--no-env-file','-e',smoke],{cwd:source,timeout:20000,stdio:'pipe',
      env:{HOME:tmp,PATH:process.env.PATH,UWORK_DATA:join(tmp,'probe'),BUN_INSTALL_AUTO:'disable'}})
  } catch { throw Error('Candidate failed its isolated health check. Current build unchanged.') }
}

async function latest(tmp:string, version:string) {
  const response=await fetch('https://api.github.com/repos/uworkTech/uwork4/releases/latest',{
    signal:AbortSignal.timeout(12000),headers:{'User-Agent':'uwork4/'+version}
  })
  if (!response.ok) throw Error('Cannot read GitHub releases. No changes made.')
  const {tag_name:tag}=await response.json()
  if (typeof tag!=='string' || !tag.startsWith('v') || !release.test(tag.slice(1))) throw Error('Invalid release tag.')
  const next=tag.slice(1)
  const current=version.split('.').map(Number)
  const diff=next.split('.').map((part,i)=>Number(part)-current[i]).find(n=>n!==0)
  if (!diff || diff<0) return
  const path=join(tmp,'source')
  execFileSync('git',['clone','-q','--depth=1','--branch',tag,'--single-branch','https://github.com/uworkTech/uwork4.git',path],
    {timeout:90000,stdio:'pipe',env:{HOME:tmp,PATH:process.env.PATH,GIT_TERMINAL_PROMPT:'0'}})
  if (buildVersion(path)!==next) throw Error('Tag and package version disagree.')
  return path
}

function stage(source:string, builds:string) {
  const name=buildVersion(source)
  const target=mkdtempSync(join(builds,name+'-'))
  try {
    for (const entry of ['src','web','docs','examples','tests','package.json','start.command','compose.yaml',
      'local.ts','dispatch.ts','README.md','README.zh-CN.md','LICENSE','CHANGELOG.md','SECURITY.md','CONTRIBUTING.md']) {
      cpSync(join(source,entry),join(target,entry),{recursive:true,filter:file=>{
        if (basename(file).startsWith('.')) return false
        if (lstatSync(file).isSymbolicLink()) throw Error('Symbolic links are not allowed in a release.')
        return true
      }})
    }
    return target
  } catch (e) { rmSync(target,{recursive:true,force:true}); throw e }
}

export async function switchBuild(command:'install'|'upgrade'|'rollback',dir:string,from?:string) {
  const home=join(homedir(),'.local')
  const base=join(home,'share','uwork4')
  const builds=join(base,'builds')
  const link=join(home,'bin','uwork4')
  const current=join(base,'current'), previous=join(base,'previous')
  const entry=join(current,'start.command')
  if (from && command!=='upgrade') throw Error('--from is for upgrade only.')
  const data=resolve(dir)
  if (data==='/' || base===data || base.startsWith(data+'/') || data.startsWith(base+'/')) throw Error('Use separate install and data directories.')
  mkdirSync(builds,{recursive:true,mode:0o700})
  mkdirSync(join(home,'bin'),{recursive:true,mode:0o700})
  const lock=join(base,'switch.lock')
  mkdirSync(lock)
  let tmp:string|undefined, candidate:string|undefined, unlock:(()=>void)|undefined
  try {
    const active=pointer(current), prior=pointer(previous), bin=pointer(link)
    if (bin && bin!==entry) throw Error('Another command already owns ~/.local/bin/uwork4.')
    if (command==='install' && active) {
      if (!bin) symlinkSync(entry,link)
      return {ok:true,changed:false,version:buildVersion(active),command:link}
    }
    if (command!=='install' && !active) throw Error('Run ./start.command install first.')
    if (command==='rollback' && !prior) throw Error('No previous build.')
    tmp=mkdtempSync(join(base,'check-'))
    if (command==='rollback') candidate=prior
    else {
      const source=command==='install'?root:from??await latest(tmp,buildVersion(active!))
      if (!source) return {ok:true,changed:false,version:buildVersion(active!)}
      candidate=stage(realpathSync(source),builds)
    }
    verify(candidate!,tmp)
    unlock=guardWorkspace(dir,true)
    let backup:string|undefined
    if (active) {
      backup=mkdtempSync(join(base,'backup-'))
      cpSync(dir,join(backup,'workspace'),{recursive:true,filter:file=>!basename(file).startsWith('.uwork-')})
      activate(previous,active)
    }
    try {
      activate(current,candidate!)
      if (!bin) symlinkSync(entry,link)
      verify(current,tmp)
    } catch (e) {
      if (active) activate(current,active)
      else if (pointer(current)) unlinkSync(current)
      if (prior) activate(previous,prior)
      else if (pointer(previous)) unlinkSync(previous)
      if (!bin && pointer(link)===entry) unlinkSync(link)
      throw e
    }
    return {ok:true,changed:true,version:buildVersion(current),backup,command:link}
  } finally {
    unlock?.()
    if (candidate && candidate!==pointer(current) && command!=='rollback') rmSync(candidate,{recursive:true,force:true})
    if (tmp) rmSync(tmp,{recursive:true,force:true})
    rmSync(lock,{recursive:true})
  }
}
