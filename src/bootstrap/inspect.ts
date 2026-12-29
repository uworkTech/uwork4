import { execFileSync } from 'node:child_process'
import { basename } from 'node:path'
import { realpathSync } from 'node:fs'
import { importGraph, type Source } from './imports'
import { giteaRoot } from '../config/gitea.mjs'

const languages = { ts:'TypeScript', tsx:'TypeScript', js:'JavaScript', mjs:'JavaScript', jsx:'JavaScript',
  py:'Python', go:'Go', rs:'Rust', java:'Java', kt:'Kotlin', swift:'Swift', vue:'Vue', php:'PHP', rb:'Ruby', cs:'C#' }
const safe = /^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,39}$/
const repoName = /^[a-zA-Z0-9][\w.-]*(\/[a-zA-Z0-9][\w.-]*)+$/

function repository(remote: string, giteaOrigin?: string) {
  // Drop credentials, host, query and fragment. Never include a remote URL in a draft.
  try {
    let path: string | undefined
    if(remote.includes('://')){
      const url=new URL(remote)
      const site=giteaOrigin?giteaRoot(giteaOrigin):null
      const prefix=site&&site.origin===url.origin?site.pathname.replace(/\/$/,'')+'/':'/'
      if(!url.pathname.startsWith(prefix))return
      path=url.pathname.slice(prefix.length)
    }else path=remote.match(/^(?:[^@:]+@)?[^/:]+:(.+)$/)?.[1]
    const slug = path?.replace(/\.git$/, '')
    if (slug && repoName.test(slug)) return slug
  } catch {}
}

// Inspect committed paths and bounded manifest blobs. Do not follow links or run project scripts.
export function inspectProject(folder: string, options: {key?: string; repo?: string; giteaOrigin?: string} = {}) {
  const git = (...args: string[]) => execFileSync('git', ['--no-replace-objects', '-C', folder, ...args], {
    timeout: 10000, maxBuffer: 8 * 1024 * 1024, encoding: 'utf8', stdio: ['ignore','pipe','ignore'],
    env: { PATH: process.env.PATH, GIT_NO_LAZY_FETCH: '1', GIT_TERMINAL_PROMPT: '0' }
  })
  let root: string, head: string, tree: string
  try {
    root = realpathSync(git('rev-parse','--show-toplevel').trimEnd())
    head = git('rev-parse','--verify','HEAD^{commit}').trim()
    tree = git('ls-tree','-rzl','--full-tree',head)
  } catch { throw Error('Expected a readable Git checkout with a commit (tree limit: 8 MiB). Check Git and --path.') }
  let branch = '', origin = ''
  try { branch = git('symbolic-ref','--short','HEAD').trim() } catch {}
  try { origin = git('config','--local','--get','remote.origin.url').trim() } catch {}
  const name = basename(root)
  const repo = options.repo ?? repository(origin,options.giteaOrigin) ?? (safe.test(name) ? 'local/' + name : '')
  if (!repoName.test(repo) || repo.length > 120 || repo.endsWith('.git')) throw Error('Specify --repo owner/name')
  const key = options.key ?? repo.split('/').pop()!.toLowerCase().replace(/[^a-z0-9-]+/g,'-').slice(0,40)
  if (!/^[a-z][a-z0-9-]{1,39}$/.test(key) || key === 'uwork4-console') throw Error('Choose --key with 2–40 lowercase letters, digits or hyphens, starting with a letter.')
  const counts = new Map<string, number>(), modules = new Set<string>(), deps = new Set<string>()
  const commands = new Set<string>(), manifests: string[] = []
  const sources:Source[]=[]
  let deployment = '', packages = 0
  for (const row of tree.split('\0')) {
    if (!row.startsWith('100')) continue
    const file = row.slice(row.indexOf('\t') + 1)
    if (!file || /(^|\/)(\.|node_modules\/|vendor\/|dist\/|build\/|coverage\/)/.test(file)) continue
    const parts = file.split('/'), leaf = parts.at(-1)!
    const [, ,oid,sizeText] = row.slice(0,row.indexOf('\t')).split(/\s+/)
    const size = Number(sizeText)
    const lang = languages[leaf.split('.').at(-1)!]
    if (typeof lang === 'string') {
      counts.set(lang, (counts.get(lang) ?? 0) + 1)
      const group = parts[0] === 'src' && parts.length > 2 ? parts[1] : parts[0]
      if (parts.length > 1 && safe.test(group) && !/^(tests?|examples?|docs|scripts)$/i.test(group)) {
        modules.add(group)
        if (/\.[cm]?[jt]sx?$/.test(leaf)) sources.push({path:file,oid,group,size})
      }
    }
    if (/^(docker-)?compose\.ya?ml$/.test(file)) deployment = 'Docker Compose'
    if (file === 'Dockerfile' && !deployment) deployment = 'Docker'
    if (!/^(package\.json|go\.mod|pyproject\.toml|requirements\.txt|Cargo\.toml|pom\.xml|bun\.lock)$/.test(leaf)) continue
    if (parts.some(p => !safe.test(p)) || manifests.length >= 24) continue
    manifests.push(file)
    if (leaf === 'bun.lock') commands.add('bun')
    if (packages++ >= 12) continue
    if (size > 256000) continue
    const body = git('cat-file','blob',oid)
    if (leaf === 'package.json') {
      try {
        const pkg = JSON.parse(body)
        for (const dep of Object.keys(pkg.dependencies ?? {})) {
          if (/^(@[\w.-]+\/)?[\w.-]{1,60}$/.test(dep)) deps.add(dep)
        }
        for (const task of ['dev','start','build','test','lint']) if (typeof pkg.scripts?.[task] === 'string') commands.add(task)
        if (pkg.packageManager?.startsWith('bun@')) commands.add('bun')
      } catch { /* malformed manifests are evidence, not execution instructions */ }
    } else if (leaf === 'requirements.txt') {
      for (const line of body.split('\n')) {
        const dep = line.match(/^([\w.-]{1,60})(?=[=><~!;\[]|$)/)?.[1]
        if (dep) deps.add(dep)
      }
    }
  }
  const stack = [...counts].sort((a,b) => b[1]-a[1]).map(([lang]) => lang)
  const components = [...modules].slice(0,24)
  const {edges,coverage}=importGraph(root,components,sources)
  const graph = {
    hosts: deployment ? [{id:'draft',name:'Draft host',role:deployment,address:'',vpn:''}] : [],
    nodes: (components.length ? components : [key]).map((label,i) => ({
      id:'module-'+i, name:label, stage:'now', application:key, capability:label,
      layer:/^(web|ui|frontend|client)$/.test(label) ? 'UI' : 'Module',
      x:24+i%4*224, y:24+Math.floor(i/4)*124, host:deployment?'draft':'',
      mode:deployment, stack:stack.join(', '), port:'', unit:''
    })), edges
  }
  const project = {key,repo,name:key,target:head.slice(0,12),version:0,
    architecture:('Draft · '+[...stack,deployment].filter(Boolean).join(' / ')+' · '+components.join(', ')).slice(0,2000),
    features:('Review modules: '+(components.join(', ') || key)+'\nDependencies: '+[...deps].slice(0,25).join(', ')).slice(0,2000)}
  return {root,head,branch,project,stack,modules:components,deployment,commands:[...commands],
    dependencies:[...deps].slice(0,60),manifests,graph,coverage}
}
