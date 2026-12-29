// Project topology is documentation. These records never configure a worker or a deployment.
const idPattern=/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,62}$/
function check(ok,message){if(!ok)throw Error(message)}
function text(s,n,required=false){
 check(typeof s==='string'&&s.length<=n&&!/[\x00-\x1f]/.test(s)&&(!required||s.trim()),'请检查名称和字段长度')
 return s.trim()
}
const svgDeclaration='<!DOCTYPE svg PUBLIC "-//W3C//DTD SVG 1.1//EN" "http://www.w3.org/Graphics/SVG/1.1/DTD/svg11.dtd">'
export function normalizeGraph(g){
 check(g&&Array.isArray(g.hosts)&&Array.isArray(g.nodes)&&Array.isArray(g.edges),'图数据格式不正确')
 check(g.hosts.length<=60&&g.nodes.length<=200&&g.edges.length<=600,'项目图超出容量')
 const ids=new Set(),machines=new Set(),names=new Set(),stages=new Map(),positions=new Set()
 const entity=(item,type)=>{
  const id=item?.id
  check(typeof id==='string'&&idPattern.test(id)&&!ids.has(id),'编号无效或重复')
  ids.add(id)
  const name=text(item.name,60,true),key=type+name.toLowerCase()
  check(!names.has(key),'同类名称不能重复')
  names.add(key)
  return {id,name}
 }
 const hosts=g.hosts.map(h=>{
  const base=entity(h,'host:')
  machines.add(base.id)
  return {...base,role:text(h.role,100),address:text(h.address,120),vpn:text(h.vpn,80)}
 })
 const nodes=g.nodes.map(n=>{
  const base=entity(n,'node:')
  check(n.host===''||machines.has(n.host),'请先迁移主机上的组件')
  check(['both','now','target'].includes(n.stage),'请指定当前或目标架构')
  stages.set(n.id,n.stage)
  check([n.x,n.y].every(x=>Number.isInteger(x)&&x>=0&&x<=10000),'坐标无效')
  const pos=n.x+','+n.y
  check(!positions.has(pos),'所选位置已有组件')
  positions.add(pos)
  const groups={}
  if(n.board!==undefined){
   const {x,y,group}=n.board||{}
   check([x,y].every(v=>Number.isInteger(v)&&v>=0&&v<=10000),'画布坐标无效')
   groups.board={x,y,group:text(group,48)}
  }
  for(const key of ['layer','application','capability']){
   if(n[key]!==undefined)groups[key]=text(n[key],48)
  }
  return {...base,...groups,host:n.host,stage:n.stage,x:n.x,y:n.y,mode:text(n.mode,40),stack:text(n.stack,180),
   port:text(n.port,180),unit:text(n.unit,120)}
 })
 const pairs=new Set()
 const edges=g.edges.map(e=>{
  const {from,to,stage}=e||{}
  check(stages.has(from)&&stages.has(to)&&from!==to,'请连接两个不同的现有组件')
  const label=text(e.label,48,true)
  check(['both','now','target'].includes(stage)&&['now','target'].some(v=>
   [stage,stages.get(from),stages.get(to)].every(s=>s==='both'||s===v)),'关系与组件的显示范围冲突')
  const key=JSON.stringify([from,to,label,stage])
  check(!pairs.has(key),'关系重复')
  pairs.add(key)
  return {from,to,label,stage}
 })
 const result={hosts,nodes,edges}
 for(const scope of ['now','target']){
  const svg=g.artwork?.[scope]
  if(svg===undefined)continue
  // Store the original (including draw.io metadata) as opaque image data.
  const source=typeof svg==='string'?svg.replace(svgDeclaration,''):''
  check(typeof svg==='string'&&Buffer.byteLength(svg)<=1024*1024&&
   /^\s*(?:<\?xml[^>]*>\s*)?(?:<!--[\s\S]*?-->\s*)?<svg[\s/>]/.test(source)&&
   !/<!DOCTYPE|<!ENTITY|<(?:[\w.-]+:)?script\b|\son\w+\s*=|<\?xml-stylesheet/i.test(source),'请使用不含脚本、最大 1 MiB 的 SVG')
  result.artwork??={}
  result.artwork[scope]=svg
 }
 return result
}

export function topologyStore(db,catalog){
 db.run('CREATE TABLE IF NOT EXISTS topology_versions(project TEXT NOT NULL,version INTEGER NOT NULL,at TEXT NOT NULL,body TEXT NOT NULL,PRIMARY KEY(project,version))')
 const head=db.query('SELECT version FROM topology_versions WHERE project=? ORDER BY version DESC LIMIT 1')
 const read=db.query('SELECT at,body FROM topology_versions WHERE project=? AND version=?')
 const write=db.query('INSERT INTO topology_versions VALUES(?,?,?,?)')
 const save=db.transaction((key,version,graph)=>{
  check(version===(head.get(key)?.version??0),'图已更新，请刷新后合并修改')
  const body=JSON.stringify(normalizeGraph(graph))
  write.run(key,version+1,new Date().toISOString(),body)
 })
 return input=>{
  const {key,version,action}=input
  check(typeof key==='string'&&idPattern.test(key)&&catalog.get(key),'项目不存在')
  if(action==='saveTopology')save.immediate(key,version,input.graph)
  const latest=head.get(key)?.version??0
  const revision=action==='readTopology'&&version!==undefined?version:latest
  check(Number.isSafeInteger(revision)&&revision<=latest&&revision>=(latest?1:0),'版本不存在')
  const row=read.get(key,revision)
  return {key,version:revision,latest,at:row?.at,graph:row?JSON.parse(row.body):{hosts:[],nodes:[],edges:[]},
   projects:catalog.list().map(({key,name,version,repo})=>({key,name,version,repo}))}
 }
}
