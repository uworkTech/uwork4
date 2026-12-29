import { existsSync, mkdirSync, readdirSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

// A shared activity marker per process; an upgrader takes the exclusive gate first.
export function guardWorkspace(dir: string, exclusive = false) {
  mkdirSync(dir, {recursive:true, mode:0o700})
  const gate = join(dir,'.uwork-maintenance')
  const marker = exclusive ? gate : join(dir,'.uwork-active-'+crypto.randomUUID())
  const busy = 'Workspace busy. Stop the workbench, wait for dispatch to finish and retry.'
  try { writeFileSync(marker,String(process.pid),{flag:'wx',mode:0o600}) }
  catch { throw Error(busy) }
  let held = true
  function release() {
    if (!held) return
    held = false
    process.off('exit',release)
    unlinkSync(marker)
  }
  process.once('exit',release)
  try {
    if (exclusive) {
      for (const name of readdirSync(dir).filter(n=>n.startsWith('.uwork-active-'))) {
        const path=join(dir,name)
        try {
          const pid=Number(readFileSync(path,'utf8'))
          if (!Number.isSafeInteger(pid) || pid<=0) throw Error(busy)
          process.kill(pid,0)
          throw Error(busy)
        } catch (e) {
          if (e.code==='ESRCH') unlinkSync(path)
          else if (e.code!=='ENOENT') throw Error(busy)
        }
      }
    } else if (existsSync(gate)) throw Error(busy)
    return release
  } catch (e) { release(); throw e }
}
