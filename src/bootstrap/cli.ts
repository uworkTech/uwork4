import { parseArgs } from 'node:util'
import { resolve } from 'node:path'
import { readFileSync } from 'node:fs'
import { dataDirectory, settings } from '../config/settings.mjs'
import { giteaDirectory } from '../config/gitea.mjs'
import { forge } from '../integrations/forge.mjs'
import { inspectProject } from './inspect'
import { initialize, draftNote, localFile } from './init'
import { doctor } from './doctor'
import { version } from '../../package.json'

const usage = `uwork4 ${version}
  install                        Install this trusted source for the current user
  setup [--path <checkout>]      Prepare the local workspace; optionally register a project
  inspect [--path <checkout>]    Preview committed files without executing them (--markdown)
  init [--path <checkout>]       Register a draft, graph and first review order once
  doctor                         Check workspace, projects and executor configuration
  gitea [--repo owner/name]      List configured repositories or read HEAD [--pr N [--head SHA]]
  dispatch plan|run|resume ...   Use the configured executor for an existing order
  start                          Run the workbench on loopback (foreground)
  upgrade [--from <source>]      Install a newer stable release or a trusted local build
  rollback                       Switch to the previous build, keeping the workspace
Options: --json, --guide, --key <slug>, --repo owner/name, --agent <executor-alias>,
         --model <name>, --tools <commit>, --skill <name>, --mcp <name>`

const argv=process.argv.slice(2)
const json=argv.includes('--json')
try {
  const {values:v,positionals}=parseArgs({args:argv,allowPositionals:true,strict:true,options:{
    json:{type:'boolean'},guide:{type:'boolean'},help:{type:'boolean'},version:{type:'boolean'},
    markdown:{type:'boolean'},path:{type:'string'},key:{type:'string'},repo:{type:'string'},
    from:{type:'string'},agent:{type:'string'},model:{type:'string'},tools:{type:'string'},
    pr:{type:'string'},head:{type:'string'},
    skill:{type:'string',multiple:true},mcp:{type:'string',multiple:true}
  }})
  const [cmd]=positionals
  if (v.guide) console.log(readFileSync(new URL('../../docs/setup.md',import.meta.url),'utf8'))
  else if (v.version) console.log(version)
  else if (v.help || !cmd) console.log(usage)
  else {
    if (positionals.length!==1) throw Error('Use --path <checkout>. See --help.')
    if(cmd!=='gitea'&&(v.pr!==undefined||v.head!==undefined))throw Error('Use --pr and --head only with gitea.')
    if (process.env.UWORK_MODE && process.env.UWORK_MODE!=='local' ||
        ['INBOX_TOKEN','INBOX_STORE','INBOX_BIND','UWORK_SITE_FILE','UWORK_EXECUTION_FILE','CONSOLE_AUTO_RELEASE'].some(k=>k in process.env))
      throw Error('Bootstrap is available only in a local workspace.')
    const dir=dataDirectory()
    const base=process.env.UWORK_CALLER || process.cwd()
    const inspect=()=>inspectProject(resolve(base,v.path??'.'),{key:v.key,repo:v.repo,giteaOrigin:settings(dir).gitea?.origin})
    const options={agent:v.agent,model:v.model,tools:v.tools,skill:v.skill,mcp:v.mcp}
    let result
    switch (cmd) {
      case 'gitea': {
        const config=settings(dir).gitea
        const repos=giteaDirectory(config)
        if(!config)throw Error('Configure gitea in workbench.json first.')
        if(v.repo===undefined&&v.pr===undefined&&v.head===undefined){result=repos;break}
        const entry=repos.find(r=>r.repo===v.repo)
        if(!entry)throw Error('Choose a configured repository with --repo owner/name.')
        if(v.pr!==undefined&&!/^[1-9]\d*$/.test(v.pr)||v.head!==undefined&&v.pr===undefined)
          throw Error('Expected --pr <positive number> [--head <commit>].')
        const remote=forge({provider:'gitea',origin:config.origin,...entry})
        const number=v.pr===undefined?undefined:Number(v.pr)
        result={repo:entry.repo,...(v.head===undefined?remote.inspect(number):remote.verify(number,v.head))}
        break
      }
      case 'inspect': {
        const profile=inspect()
        result=v.markdown ? draftNote(profile) : profile
        break
      }
      case 'setup':
      case 'init': {
        const withProject=cmd==='init'||v.path!==undefined
        if (!withProject && (v.key || v.repo || Object.values(options).some(Boolean))) throw Error('Specify --path to register a project.')
        const project=await initialize(dir,withProject?inspect():undefined,options)
        result={...project,...doctor(dir),next:'uwork4 start'}
        break
      }
      case 'doctor': result=doctor(dir); break
      case 'install':
      case 'upgrade':
      case 'rollback': {
        localFile(dir)
        const {switchBuild}=await import('./install')
        result=await switchBuild(cmd,dir,v.from ? resolve(base,v.from) : undefined)
        break
      }
      default: throw Error('Unknown command. See uwork4 --help.')
    }
    if (result.ok===false) process.exitCode=1
    if (json) console.log(JSON.stringify(result))
    else if (typeof result==='string') console.log(result)
    else if (result.checks) {
      if (result.ticket) console.log(result.created?'Created':'Reused',result.key,result.ticket,result.exported?'· export verified':'· '+result.stage)
      if (result.changed) console.log('HEAD changed. The original draft was preserved.')
      for (const c of result.checks) console.log('['+c.state+']',c.name,c.fix??'')
      console.log('Detected on PATH (not authenticated):',result.agents.join(', ')||'none')
      if (result.next) console.log('Next:',result.next)
    } else console.log(JSON.stringify(result,null,2))
  }
} catch (error) {
  const message=error instanceof Error?error.message:'Command failed'
  if (json) console.log(JSON.stringify({ok:false,error:message}))
  else console.error(message)
  process.exitCode=1
}
