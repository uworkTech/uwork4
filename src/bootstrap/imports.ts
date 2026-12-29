import { execFileSync } from 'node:child_process'
import { posix } from 'node:path'

export type Source = { path:string; oid:string; group:string; size:number }

const extensions = ['.ts','.tsx','.js','.jsx','.mjs','.mts','.cjs','.cts']

// Parse committed sources without invoking the build system or resolving packages.
// Bound both work and memory even when a checkout includes generated sources.
export function importGraph(folder:string, modules:string[], sources:Source[]) {
  const groups=new Map(sources.map(file=>[file.path,modules.indexOf(file.group)]))
  let bytes=0
  const files:Source[]=[]
  for (const file of sources) {
    if (!modules.includes(file.group) || file.size>128*1024 || bytes+file.size>4*1024*1024) continue
    bytes+=file.size
    files.push(file)
    if (files.length>=256) break
  }
  const edges:{from:string;to:string;stage:string;label:string}[]=[]
  const seen=new Set<string>()
  let parsed=0
  if (files.length) {
    const blobs=execFileSync('git',['--no-replace-objects','-C',folder,'cat-file','--batch'],{
      input:files.map(f=>f.oid+'\n').join(''),maxBuffer:5*1024*1024,timeout:15000,
      stdio:['pipe','pipe','pipe'],env:{PATH:process.env.PATH,GIT_NO_LAZY_FETCH:'1',GIT_TERMINAL_PROMPT:'0'}
    })
    let offset=0
    for (const file of files) {
      const end=blobs.indexOf(10,offset)
      if (end<0 || blobs.toString('ascii',offset,end)!==file.oid+' blob '+file.size) throw Error('Cannot read Git snapshot.')
      const code=blobs.toString('utf8',end+1,end+1+file.size)
      offset=end+2+file.size
      const loader=file.path.endsWith('x')?'tsx':/\.[cm]?ts$/.test(file.path)?'ts':'js'
      let references
      try { references=new Bun.Transpiler({loader}).scanImports(code); parsed++ }
      catch { continue }
      for (const {path} of references) {
        if (!path.startsWith('./') && !path.startsWith('../')) continue
        const base=posix.join(posix.dirname(file.path),path)
        const paths=[base,...extensions.map(ext=>base+ext),...extensions.map(ext=>base+'/index'+ext)]
        const target=paths.find(p=>groups.has(p))
        if (!target) continue
        const from=groups.get(file.path)!, to=groups.get(target)!
        if (to<0 || from===to || seen.has(from+':'+to)) continue
        seen.add(from+':'+to)
        edges.push({from:'module-'+from,to:'module-'+to,stage:'now',label:'import'})
      }
    }
  }
  return {edges,coverage:{parsed,total:sources.length}}
}
