import type { Database } from 'bun:sqlite'

type Registration = {
  key: string; ticket: string; head: string; draft: string; agent: string | null
}

export function registrations(db: Database) {
  if (!db.query("SELECT 1 FROM sqlite_master WHERE type='table' AND name='bootstrap_projects'").get()) return []
  return db.query<Registration, []>('SELECT key,ticket,head,draft,agent FROM bootstrap_projects ORDER BY rowid DESC').all()
}

// Deliberately omit checkout paths, credentials, command arguments and prompts from the web view.
export function readiness(db: Database) {
  const projects = registrations(db).map(row => {
    const order = db.query<{data:string},[string]>('SELECT data FROM events WHERE id=? ORDER BY version DESC LIMIT 1').get(row.ticket)
    const state = order && JSON.parse(order.data)
    const bound = state?.projectKey === row.key && !!db.query('SELECT 1 FROM tickets WHERE id=?').get(row.ticket)
    return { ...row, version: state?.version, stage: state?.stage, agent:state?.agentRef ?? null,
      ready: !!(bound && state.note && state.projectVersion && state.stage !== '阻塞') }
  })
  return { projects, ready: projects.length > 0 && projects.every(p => p.ready) }
}
