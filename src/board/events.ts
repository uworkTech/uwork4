import {consoleKey} from '../workspace/projects'

export const projectOf=item=>item?.projectKey??consoleKey

// Append the status message and event in the caller's transaction.
export function boardEvents(db,store,catalog,consoleBinding){
 db.run('CREATE TABLE IF NOT EXISTS events(id TEXT, version INTEGER, data TEXT NOT NULL, PRIMARY KEY(id, version))')
 const history=db.query('SELECT data FROM events WHERE id=? ORDER BY version DESC LIMIT 50')
 const log=id=>history.all(id).map(row=>JSON.parse(row.data))
 function current(id){
  const event=log(id)[0]
  if(event)return {priority:'待定',milestone:'待排期',note:'',owner:'',run:'',progress:'',...event}
  const extra=store.get(id)?.extra
  const key=extra?.projectKey
  const revision=Number(extra?.projectVersion)
  const project=key&&(Number.isSafeInteger(revision)&&revision>0&&catalog.get(key,revision)||catalog.get(key))
  return {version:0,priority:'待定',milestone:'待排期',stage:'待评估',note:'',owner:'',run:'',progress:'',
   ...(key?{projectKey:key,projectVersion:project?.version}:{})}
 }
 function requirement(id){
  const item=store.get(id)
  if(item?.kind!=='requirement')return null
  return {...current(id),title:item.title||item.message.slice(0,80)}
 }
 function writeEvent(id,next,reply){
  if(consoleBinding&&projectOf(next)===consoleKey&&next.job&&!next.job.binding){
   const prior=current(id).job
   next.job.binding=prior?.attempt===next.job.attempt?prior.binding:consoleBinding
  }
  if(next.usage?.run!==next.run)delete next.usage
  store.append(id,'status/'+next.version,next.by,reply)
  db.run('INSERT INTO events VALUES(?,?,?)',[id,next.version,JSON.stringify(next)])
 }
 return {log,current,requirement,writeEvent}
}
