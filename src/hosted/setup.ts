// One-shot container. Never print passwords, hand root credentials to the app,
// or silently regenerate missing credentials on an initialized installation.
import {existsSync, readFileSync, writeFileSync, chownSync, chmodSync} from 'node:fs'
import {randomBytes} from 'node:crypto'
import {execFileSync} from 'node:child_process'
import {join} from 'node:path'

const data='/data', db='/mysql-init', forge='/binding'
const app=1000, mysql=999
function own(path:string,id:number,mode:number){
  chownSync(path,id,id)
  chmodSync(path,mode)
}
function secret(path:string,owner:number,value=randomBytes(32).toString('hex')){
  writeFileSync(path,value+'\n',{mode:0o600,flag:'wx'})
  own(path,owner,0o600)
  return value
}
for(const [path,id] of [[data,app],[db,mysql],[forge,app]] as const)own(path,id,0o700)
const marker=join(data,'initialized')
if(existsSync(marker)){
  for(const file of ['admin-password','mysql.json','ca.crt'].map(f=>join(data,f))
    .concat(['root','password','ca.crt','server.crt','server.key'].map(f=>join(db,f)))){
    if(!existsSync(file))throw Error('Incomplete installation. Restore all volumes together.')
  }
}else{
  const openssl=(...args:string[])=>execFileSync('openssl',args,{cwd:db,stdio:'ignore'})
  if(existsSync('/binding/token'))throw Error('Missing workspace. Restore all volumes together.')
  secret(db+'/root',mysql)
  const password=secret(db+'/password',mysql)
  openssl('req','-x509','-newkey','rsa:3072','-nodes','-days','3650','-subj','/CN=uwork4 local CA',
    '-addext','keyUsage=critical,keyCertSign,cRLSign','-keyout','/tmp/issuer.key','-out','ca.crt')
  openssl('req','-newkey','rsa:2048','-nodes','-subj','/CN=mysql','-addext','subjectAltName=DNS:mysql',
    '-keyout','server.key','-out','/tmp/server.csr')
  openssl('x509','-req','-in','/tmp/server.csr','-CA','ca.crt','-CAkey','/tmp/issuer.key',
    '-copy_extensions','copy','-days','3650','-out','server.crt')
  for(const file of ['ca.crt','server.crt','server.key'])own(join(db,file),mysql,0o600)
  secret(data+'/ca.crt',app,readFileSync(db+'/ca.crt','utf8'))
  secret(data+'/mysql.json',app,JSON.stringify({host:'mysql',database:'uwork4',user:'uwork4',password,ca:data+'/ca.crt'}))
  secret(data+'/admin-password',app,randomBytes(24).toString('base64url'))
  secret(marker,app,'1')
}
