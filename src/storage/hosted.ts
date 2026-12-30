import {Database} from 'bun:sqlite'
import {mkdtempSync,rmSync} from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {agentCatalog} from '../workspace/agents'
import {createBoard} from '../board'
import {createJournal} from './journal'
import {initializeStore} from './mysql-store'

export function hostedSchema(db:Database){
  createJournal(db)
  return createBoard(db,{agents:agentCatalog(db)})
}

// Reuse the exact local schema and seeding rules, including agents and the
// dispatch journal. MySQL is the only persistent business store.
export function initializeHosted(dir:string){
  const folder=mkdtempSync(join(tmpdir(),'schema-'))
  try{
    const db=new Database(join(folder,'projects.sqlite'))
    try{ hostedSchema(db) }finally{ db.close() }
    initializeStore(dir,folder)
  }finally{ rmSync(folder,{recursive:true,force:true}) }
}
