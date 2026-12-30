import type {Database} from 'bun:sqlite'

export function createJournal(db: Database) {
  db.run(`CREATE TABLE IF NOT EXISTS local_dispatches(
    ref TEXT PRIMARY KEY, binding TEXT NOT NULL, candidate TEXT, created TEXT NOT NULL)`)
}
