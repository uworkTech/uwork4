import {test, expect} from 'bun:test'
import {mkdtempSync,writeFileSync,rmSync} from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {execFileSync} from 'node:child_process'
import {inspectProject} from '../src/bootstrap/inspect'
import {localServer} from '../local'

test('Gitea subpath discovery and local catalog do not register or dispatch projects',async()=>{
 const dir=mkdtempSync(join(tmpdir(),'gitea-'))
 const origin='https://git.example.org:6620/git'
 const config={origin,sshPort:6621,repositories:['team/demo'],token:'never expose'}
 try{
  const git=(...args:string[])=>execFileSync('git',['-C',dir,...args])
  git('init','-q')
  git('-c','user.name=Test','-c','user.email=test@example.org','commit','-qm','init','--allow-empty')
  git('remote','add','origin',origin+'/team/demo.git')
  expect(inspectProject(dir,{giteaOrigin:origin}).project.repo).toBe('team/demo')
  git('remote','set-url','origin','ssh://git@git.example.org:6621/team/demo.git')
  expect(inspectProject(dir,{giteaOrigin:origin}).project.repo).toBe('team/demo')
  writeFileSync(join(dir,'workbench.json'),JSON.stringify({gitea:config}))
  const app=localServer(dir,0)
  try{
   const status=await (await fetch(new URL('/bootstrap',app.url))).json()
   expect(status.projects).toEqual([])
   expect(status.gitea).toEqual([{url:origin+'/team/demo',repo:'team/demo',remote:'ssh://git@git.example.org:6621/team/demo.git'}])
   expect(JSON.stringify(status)).not.toContain(config.token)
  }finally{await app.close()}
 }finally{rmSync(dir,{recursive:true,force:true})}
})
