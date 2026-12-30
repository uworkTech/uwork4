import test from 'node:test'
import assert from 'node:assert/strict'
import {forge} from '../src/integrations/forge.mjs'
import {giteaDirectory} from '../src/config/gitea.mjs'
import {stdioExecutor} from '../src/integrations/stdio.mjs'

const sha='a'.repeat(40)
for(const [provider,repo,path,ref] of [
 ['github','team/demo','pull','pull'],
 ['gitea','team/demo','pulls','pull'],
 ['gitlab','team/sub/demo','-/merge_requests','merge-requests'],
 ['onedev','team/demo','~pulls','pulls']
]){
 test(provider+' resolves only a matching request head for the configured project',()=>{
  const origin='https://git.example.org'
  const f=forge({provider,origin,repo})
  const result=f.verify(17,sha,(url,key)=>{
   assert.equal(url,origin+'/'+repo+'.git')
   assert.equal(key,'refs/'+ref+'/17/head')
   return sha+'\t'+key
  })
  assert.equal(result.delivery,origin+'/'+repo+'/'+path+'/17')
  assert.throws(()=>f.verify(17,sha,()=>sha+'\trefs/heads/main'))
  assert.throws(()=>f.verify(17,sha,(_,key)=>'b'.repeat(40)+'\t'+key))
  assert.throws(()=>f.verify('17',sha))
  assert.throws(()=>f.verify(17,sha.slice(0,8)))
 })
}
test('Gitea validates web prefix, transport and directory before invoking Git',()=>{
 const origin='https://git.example.org:6620/git',repo='team/app'
 const binding={provider:'gitea',origin,repo}
 const ssh='ssh://git@git.example.org:6621/team/app.git'
 const cfg={origin,sshPort:6621,repositories:[repo],secret:'ignored'}
 assert.deepEqual(giteaDirectory(cfg),[{repo,url:origin+'/'+repo,remote:ssh}])
 assert.throws(()=>giteaDirectory({...cfg,repositories:[repo,'TEAM/app']}))
 for(const change of [{origin:'http://git.example.org'},{origin:origin+'/'},{origin:origin+'/../other'},
   {origin:origin+'?token=a'},{origin:origin+'#x'},{repo:'a/b/c'},{repo:'a/..'},
   {remote:origin+'/other/app.git'},{remote:'https://git.example.org/git/team/app.git'},
   {remote:'ssh://git@git.example.org:6621/git/team/app.git'},{remote:ssh.replace('git@','git:pass@')}]){
  assert.throws(()=>forge({...binding,...change}))
 }
 const remote=forge(binding)
 assert.equal(remote.inspect(undefined,()=>'').head,null)
 assert.throws(()=>remote.inspect(5,()=>''))
 assert.throws(()=>remote.verify(5,sha,()=>''))
 assert.throws(()=>remote.inspect(undefined,()=>{throw Error('access denied')}))
 assert.equal(remote.inspect(undefined,(url,ref)=>{
  assert.equal(url,origin+'/team/app.git')
  return sha+'\t'+ref
 }).head,sha)
 assert.throws(()=>remote.inspect(5,()=>sha+'\trefs/pull/6/head'))
})
test('repository and remote must agree',()=>{
 const ok={provider:'github',origin:'https://git.example.org',repo:'team/app'}
 for(const invalid of [{provider:'constructor'},{repo:'org/group/app'},{repo:'team/..'},
  {origin:'https://other@git.example.org'},{origin:'http://git.example.org'},
  {remote:'ssh://git@other.example.org/team/app.git'},{remote:'https://git.example.org/team/test.git'},
  {remote:'file:///team/app.git'},{remote:'https://git.example.org/team/app.git?q=1'}]){
  assert.throws(()=>forge({...ok,...invalid}))
 }
 assert.equal(forge({...ok,remote:'ssh://git@git.example.org:2266/team/app.git'}).review(1).number,1)
})
test('runner takes task JSON through stdin, ignores command fields and requires valid JSON',()=>{
 const config={command:process.execPath,args:['-e','process.stdin.pipe(process.stdout)'],cwd:process.cwd()}
 const task={description:'hello " $HOME',command:'ignored'}
 assert.deepEqual(stdioExecutor(config)(task),task)
 assert.throws(()=>stdioExecutor({...config,command:'relative'}))
 assert.throws(()=>stdioExecutor({...config,args:['-e','console.log("invalid")']})(task))
})
