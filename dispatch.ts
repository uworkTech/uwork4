import { Database } from 'bun:sqlite'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { dataDirectory, settings } from './src/config/settings.mjs'
import { dispatch } from './src/dispatch/dispatch'
import { guardWorkspace } from './src/config/activity'

export { dispatch }

if (import.meta.main) {
  const dir = dataDirectory()
  const [action, id, version, recoveryId] = process.argv.slice(2)
  let db: Database | undefined
  try {
    const file = settings(dir).dispatchFile || join(dir, 'dispatch.json')
    const bindings = JSON.parse(readFileSync(file, 'utf8'))
    if(process.env.UWORK_MODE==='hosted'){
      const {hostedDispatch}=await import('./src/hosted/dispatch')
      console.log(JSON.stringify(await hostedDispatch(dir,bindings,action,id,Number(version),recoveryId)))
      process.exit(0)
    }
    guardWorkspace(dir)
    db = new Database(join(dir, 'workbench.sqlite'), { readwrite: true, create: false })
    db.exec('PRAGMA foreign_keys=ON; PRAGMA busy_timeout=3000')
    const result = await dispatch(db, bindings, action, id, Number(version), undefined, recoveryId)
    console.log(JSON.stringify(result))
  } catch (err) {
    console.error(err instanceof SyntaxError ? '请检查 dispatch.json 格式' : err.message)
    process.exitCode = 1
  } finally {
    db?.close()
  }
}
