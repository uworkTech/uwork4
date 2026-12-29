// Gitea's HTTPS installation prefix is not part of its SSH repository path.
export function giteaRoot(origin){
 const web=new URL(origin)
 if(web.protocol!=='https:' || origin!==web.origin+web.pathname.replace(/\/$/,'') ||
    (web.pathname!=='/'&&!/^(\/[A-Za-z0-9_-][\w.-]*)+$/.test(web.pathname)))
  throw Error('Expected a canonical HTTPS Gitea URL without credentials or a trailing slash')
 return web
}

export function giteaRepo(repo){
 if(typeof repo!=='string'||repo.length>120||!/^([\w-][\w.-]*\/[\w-][\w.-]*)$/.test(repo)||repo.endsWith('.git'))
  throw Error('Expected a Gitea owner/repository')
 return repo
}

// Return only public navigation fields, never the operator's configuration.
export function giteaDirectory(config){
 if(config===undefined)return []
 const {origin,sshPort,repositories}=config
 const web=giteaRoot(origin)
 if(sshPort!==undefined&&(!Number.isInteger(sshPort)||sshPort<1||sshPort>65535))
  throw Error('Invalid Gitea SSH port')
 if(!Array.isArray(repositories))throw Error('Expected a Gitea repository list')
 const seen=new Set()
 return repositories.map(name=>{
  const repo=giteaRepo(name)
  if(seen.has(repo.toLowerCase()))throw Error('Duplicate Gitea repository')
  seen.add(repo.toLowerCase())
  const url=origin+'/'+repo
  return {repo,url,remote:sshPort?'ssh://git@'+web.hostname+':'+sshPort+'/'+repo+'.git':url+'.git'}
 })
}
