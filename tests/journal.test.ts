import { Database } from 'bun:sqlite'
import { expect, test } from 'bun:test'
import { dispatchJournal } from '../src/dispatch/journal'

test('late dispatch responses cannot overwrite a recovered result', () => {
  const db = new Database(':memory:')
  try {
    const original = dispatchJournal(db, 'task', 'config')
    const recovery = dispatchJournal(db, 'task', 'config')
    original.claim()
    expect(() => recovery.claim()).toThrow('已派发')
    original.record({ submitting: true })
    expect(() => dispatchJournal(db, 'task', 'other').resume()).toThrow('配置已变化')
    const pending = { pending: 'run-42' }
    recovery.record(pending, recovery.resume())
    recovery.record({ number: 42 }, pending)
    expect(() => original.record({ pending: 'run-43' }, { submitting: true })).toThrow('绑定已变化')
    expect(original.resume()).toEqual({ number: 42 })
  } finally {
    db.close()
  }
})
