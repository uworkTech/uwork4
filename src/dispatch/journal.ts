import type { Database } from 'bun:sqlite'

type Row = { binding: string; candidate: string | null }

// A task can be claimed once. Only the original configuration may resume it.
export function dispatchJournal(db: Database, ref: string, binding: string) {
  db.run(`CREATE TABLE IF NOT EXISTS local_dispatches(
    ref TEXT PRIMARY KEY, binding TEXT NOT NULL, candidate TEXT, created TEXT NOT NULL)`)

  function claim() {
    const { changes } = db.run(
      'INSERT OR IGNORE INTO local_dispatches VALUES (?,?,NULL,?)',
      [ref, binding, new Date().toISOString()]
    )
    if (!changes) throw Error('该版本已派发，请用 resume 核对已有结果')
  }

  function resume() {
    const row = db.query<Row, [string]>(
      'SELECT binding,candidate FROM local_dispatches WHERE ref=?'
    ).get(ref)
    if (!row?.candidate) throw Error('没有可恢复的结果，请先核对外部任务')
    if (row.binding !== binding) throw Error('派发后配置已变化，请先核对原配置')
    return JSON.parse(row.candidate)
  }

  // A slow response must not overwrite a newer recovery or receipt.
  function record(value: object, expected: object | null = null) {
    const { changes } = db.run(
      'UPDATE local_dispatches SET candidate=? WHERE ref=? AND binding=? AND candidate IS ?',
      [JSON.stringify(value), ref, binding, expected === null ? null : JSON.stringify(expected)]
    )
    if (changes !== 1) throw Error('运行绑定已变化，请刷新后核对')
  }

  return { claim, resume, record }
}
