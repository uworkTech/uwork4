const graphText=globalThis.workbenchText??(value=>value)
// One graph drives both architecture views and the host inventory.
const graphScope={both:graphText("当前与目标"),now:graphText("仅当前"),target:graphText("仅目标")}
const spacing={x:226,y:116}
function freePosition(nodes){
 for(let i=0;;i++){
  const x=i%5*spacing.x+20,y=Math.floor(i/5)*spacing.y+22
  if(!nodes.some(n=>Math.abs(n.x-x)<184&&Math.abs(n.y-y)<88))return {x,y}
 }
}
function graphLinks(nodes,edges){
 const index=new Map(nodes.map(n=>[n.id,n]))
 return edges.map(({from,to,label})=>{
  const a=index.get(from),b=index.get(to)
  const dx=b.x-a.x,dy=b.y-a.y
  const factor=Math.min(.48,1/Math.max(Math.abs(dx)/87,Math.abs(dy)/35))
  const x=a.x+87+dx*factor,y=a.y+35+dy*factor
  const u=b.x+87-dx*factor,v=b.y+35-dy*factor
  let d=`M${x} ${y} L${u} ${v}`
  if(!dy&&Math.abs(dx)>spacing.x+10)
   d=`M${a.x+87} ${a.y+70} v17 H${b.x+87} v-17`
  if(!dx&&Math.abs(dy)>spacing.y+10)
   d=`M${a.x+174} ${a.y+35} h19 V${b.y+35} h-19`
  return `<path d="${d}" marker-end="url(#arrowhead)"><title>${escapeText(a.name+' → '+b.name+' · '+label)}</title></path>`
 }).join('')
}

// Scene geometry is shared by the inline vector view and the editable draw.io export.
function architectureScene(nodes,edges){
 const colors=['#225ac6','#067864','#7146b0','#a35414','#126e94','#7644a0','#566885']
 const groups=new Map(),placed=nodes.filter(n=>n.board)
 const items=(placed.length?placed:nodes).map(n=>{
  const {x,y,group}=n.board||n
  if(group&&!groups.has(group))groups.set(group,{title:group,color:colors[groups.size%colors.length],members:[]})
  const parent=groups.get(group)
  const app=n.application!==n.name&&!group?.includes(n.application)?n.application:''
  const detail=n.stage==='target'?graphText("规划 · ")+(app||n.capability||n.name):[app,n.capability].filter(Boolean).join(' · ')
  const item={id:n.id,n,x:x+30,y:y+60,w:170,h:80,color:parent?.color||colors[0],
   detail:detail.length>18&&n.capability?n.capability:detail}
  parent?.members.push(item)
  return item
 })
 const frames=[...groups.values()].map(({title,color,members})=>{
  const x=Math.min(...members.map(i=>i.x))-22,y=Math.min(...members.map(i=>i.y))-53
  return {title,color,x,y,w:Math.max(...members.map(i=>i.x+i.w))-x+22,h:Math.max(...members.map(i=>i.y+i.h))-y+22}
 })
 const index=new Map(items.map(i=>[i.id,i]))
 const links=edges.filter(r=>index.has(r.from)&&index.has(r.to)).map(edge=>{
  const a=index.get(edge.from),b=index.get(edge.to)
  const x=a.x+a.w/2,y=a.y+a.h/2,u=b.x+b.w/2,v=b.y+b.h/2
  const mx=(x+u)/2,my=(y+v)/2
  let points,labelX=mx,labelY=my-11
  if(Math.abs(y-v)<a.h+12){
   const dx=Math.sign(u-x)*a.w/2
   points=[[x+dx,y],[mx,y],[mx,v],[u-dx,v]]
  }else if(Math.abs(y-v)>320&&Math.abs(x-u)<a.w){
   const side=Math.max(x,u)+132,dy=Math.sign(v-y)
   points=[[x+48,y+40*dy],[x+48,y+105*dy],[side,y+105*dy],[side,v-110*dy],[u,v-110*dy],[u,v-40*dy]]
   labelX=side;labelY=my
  }else{
   const dy=Math.sign(v-y)*a.h/2
   const port=x===u?x:x+Math.sign(u-x)*48
   points=[[port,y+dy],[port,my],[u,my],[u,v-dy]]
   labelX=(port+u)/2;labelY=x===u?my-15:my
  }
  return {edge,points,labelX,labelY}
 })
 const left=Math.min(...items.map(i=>i.x),10000)-40,top=Math.min(...items.map(i=>i.y),10000)-78
 return {items,frames,links,left,top,width:Math.max(300,...items.map(i=>i.x+i.w+40-left),...links.map(l=>l.labelX+52-left)),
  height:Math.max(130,...items.map(i=>i.y+i.h+40-top))}
}
function sceneSvg(scene,nodes){
 const {frames,items,links,left,top,width,height}=scene,e=escapeText
 const short=(s,l)=>{
  let width=0,label=''
  for(const char of s){
   width+=char.charCodeAt(0)<128 ? .56 : 1
   if(width>l)return e(label+'…')
   label+=char
  }
  return e(label)
 }
 return `<svg class="arch-svg" xmlns="http://www.w3.org/2000/svg" viewBox="${left} ${top} ${width} ${height}" font-family="system-ui,sans-serif" aria-label="${graphText("应用架构与调用关系")}">
 <defs><marker id="arch-tip" markerWidth="8" markerHeight="8" refX="7" refY="4" orient="auto"><path d="M0 0L8 4L0 8Z" fill="#435e84"/></marker></defs>
 ${frames.map(({x,y,w,h,title,color})=>`<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="16" fill="${color}" fill-opacity=".06" stroke="${color}" stroke-opacity=".55" stroke-dasharray="6 4"/>
 <text x="${x+(w>300?w/2:16)}" text-anchor="${w>300?'middle':'start'}" y="${y+30}" font-weight="650" font-size="16" fill="${color}">${short(title,Math.floor(w/16)-2)}</text>`).join('')}
 ${links.map(({edge,points,labelX,labelY})=>`<g><title>${e(edge.label)}</title><polyline fill="none" stroke="#435e84" stroke-width="2" marker-end="url(#arch-tip)" points="${points.map(p=>p.join(',')).join(' ')}"/>
 <text x="${labelX}" y="${labelY}" text-anchor="middle" font-size="14" font-weight="550" fill="#344c70" stroke="white" stroke-width="6" stroke-linejoin="round" paint-order="stroke">${short(edge.label,6)}</text></g>`).join('')}
 ${items.map(({n,x,y,w,h,color,detail})=>`<g transform="translate(${x} ${y})" tabindex="0" role="button" data-kind="nodes" data-index="${nodes.indexOf(n)}" aria-label="${e(n.name)}">
 <title>${e(n.name+' · '+detail)}</title><rect width="${w}" height="${h}" rx="10" stroke="${color}" fill="white" stroke-width="1.5" ${n.stage==='target'?'stroke-dasharray="5 3"':''}/>
 <text x="85" y="34" text-anchor="middle" fill="#152e51" font-size="18" font-weight="650">${short(n.name,8)}</text>
 <text x="85" y="58" text-anchor="middle" fill="${color}" font-size="14">${short(detail,11)}</text></g>`).join('')}</svg>`
}
function drawioSource({frames,items,links,left,top}){
 const e=escapeText
 const box=({x,y,w,h},id,label,style)=>`<mxCell id="${id}" value="${e(label).replaceAll('\n','&#10;')}" style="rounded=1;whiteSpace=wrap;html=0;fontSize=15;${style}" vertex="1" parent="1"><mxGeometry x="${x-left}" y="${y-top}" width="${w}" height="${h}" as="geometry"/></mxCell>`
 return `<mxfile><diagram name="Architecture"><mxGraphModel page="0"><root><mxCell id="0"/><mxCell id="1" parent="0"/>
 ${frames.map((f,i)=>box(f,'frame'+i,f.title,`dashed=1;verticalAlign=top;align=${f.w>300?'center':'left'};spacing=10;fillColor=${f.color};fillOpacity=6;fontColor=${f.color};strokeColor=${f.color};fontStyle=1;`)).join('')}
 ${items.map(i=>box(i,'node'+i.id,i.n.name+'\n'+i.detail,`fillColor=#ffffff;strokeColor=${i.color};strokeWidth=2;dashed=${i.n.stage==='target'?1:0};`)).join('')}
 ${links.map(({edge,points},i)=>`<mxCell id="edge${i}" value="${e(edge.label)}" style="html=0;fontSize=13;labelBackgroundColor=#ffffff;strokeColor=#435e84;strokeWidth=2;endArrow=block;" edge="1" source="node${edge.from}" target="node${edge.to}" parent="1"><mxGeometry relative="1" as="geometry"><Array as="points">${points.slice(1,-1).map(([x,y])=>`<mxPoint x="${x-left}" y="${y-top}"/>`).join('')}</Array></mxGeometry></mxCell>`).join('')}
 </root></mxGraphModel></diagram></mxfile>`
}

const groupDimensions={board:graphText("架构画布"),layer:graphText("按层级"),capability:graphText("按功能"),application:graphText("按应用"),links:graphText("依赖连线")}
function groupedArchitecture(nodes,dimension,component){
 const e=escapeText
 const dims={layer:['application','capability'],application:['layer','capability'],capability:['application','layer']}
 const [column,description]=dims[dimension]
 const labels={layer:graphText("未分层"),capability:graphText("未分功能"),application:graphText("未分应用")}
 const group=(list,field)=>{
  const sections=new Map()
  for(const n of list){
   const key=n[field]||labels[field]
   if(!sections.has(key))sections.set(key,[])
   sections.get(key).push(n)
  }
  return [...sections].sort(([a],[b])=>a.localeCompare(b,'zh-CN',{numeric:true}))
 }
 return group(nodes,dimension).map(([label,members],index)=>{
  const columns=group(members,column)
  const heading=dimension==='layer'?label.replace(/^\d+\s+/,''):label
  return `<article class="arch-band">
   <div class="arch-side"><small>${String(index+1).padStart(2,'0')}</small><h3>${e(heading)}</h3><span>${members.length} ${graphText("个组件")}</span></div>
   <div class="arch-groups">${columns.map(([title,items])=>`<div class="arch-cluster">
    <h4>${e(title)}</h4><div class="arch-members">${group(items,description).map(([role,parts])=>`<div>
     <strong>${e(role)}</strong><div class="arch-parts">${parts.map(item=>component(item,
      `${e(item.name)}${item.stage==='target'?graphText(" · 规划"):''}`)).join('')}</div></div>`).join('')}</div>
   </div>`).join('')}</div></article>`
 }).join('')
}
let topologyProject='uwork4-console'
let topologyDimension='board'
async function loadTopology(root,mode,key=topologyProject,version){
 const e=escapeText
 const request=Symbol()
 root.request=request
 const active=()=>root.isConnected&&root.request===request
 const q=s=>root.querySelector(s)
 const read=(k=key,v)=>loadTopology(root,mode,k,v)
 let saved
 root.innerHTML=`<p>${graphText("读取项目图…")}</p>`
 try{saved=await projectsApi({action:'readTopology',key,version})}
 catch(err){
  if(active()){
   root.innerHTML=`<p>${e(err.message)}</p><button class="link">${graphText("重新读取")}</button>`
   q('button').onclick=()=>read()
  }
  return
 }
 if(!active())return
 globalThis.workbenchProjects?.(saved.projects)
 topologyProject=key
 const deploying=mode==='deploy',archived=saved.latest!==saved.version
 const graph=structuredClone(saved.graph)
 let changed=false,scale=1,scope=mode==='target'?'target':'now'
 const options=(items,value)=>items.map(([id,text])=>`<option value="${e(id)}" ${id===value?'selected':''}>${e(text)}</option>`).join('')
 const hostName=id=>graph.hosts.find(h=>h.id===id)?.name||graphText("未分配")
 const name=id=>graph.nodes.find(n=>n.id===id)?.name||graphText("未指定")
 const button=(action,label,disabled=false)=>`<button type="button" data-op="${action}" ${disabled?'disabled':''}>${label}</button>`
 const editButton=(type,index,label)=>`<button type="button" class="graph-item" data-kind="${type}" data-index="${index}">${label}</button>`
 const leave=()=>!changed||confirm(graphText("放弃尚未保存的图表修改？"))
 function mark(){
  changed=true
  q('[data-op=save]').disabled=false
  q('output').textContent=graphText("有未保存的修改")
 }
 let scene,zoom=0,showData=false
 function renderBoard(panel,nodes,edges,scroll){
  scene=architectureScene(nodes,edges)
  const svg=graph.artwork?.[scope]
  const image=svg&&!showData
  const actions=q('.art-actions')
  actions.innerHTML=(image?button('dynamic',graphText("查看动态图"))+button('original',graphText("下载原图"))+(archived?'':button('clear',graphText("移除 SVG"))):
   (svg?button('static',graphText("查看 SVG")):'')+button('export',graphText("导出 .drawio"),!nodes.length))+
   (archived?'':button('import',svg?graphText("替换 SVG"):graphText("导入 SVG")))
  q('.graph-count').textContent=image?graphText("SVG 快照 · 不随组件变化"):`${graphText("主图")} ${scene.items.length} / ${nodes.length} ${graphText("个组件 ·")} ${scene.links.length} ${graphText("条关系")}`
  q('.graph-caption').textContent=image?graphText("静态图已嵌入。下载含绘图数据的原图可用 draw.io 继续编辑。"):
   graphText("点击组件查看关联，拖动调整布局。用 draw.io 编辑源文件后，导出 SVG 时勾选「包含绘图副本」。")
  panel.innerHTML='<div class="graph-scroll arch-board"></div>'
  const viewport=q('.arch-board')
  if(image){
   // SVG from a file is always a separate image document, never inline HTML.
   const img=new Image()
   img.alt=graphText("嵌入的架构图")
   img.src='data:image/svg+xml;charset=utf-8,'+encodeURIComponent(svg)
   viewport.append(img)
  }else if(nodes.length){
   viewport.innerHTML=sceneSvg(scene,graph.nodes)
   for(const g of viewport.querySelectorAll('g[data-kind]')){
    const n=graph.nodes[g.dataset.index]
    g.onkeydown=ev=>{if(ev.key==='Enter'||ev.key===' '){ev.preventDefault();edit('nodes',Number(g.dataset.index))}}
    if(archived)continue
    g.onpointerdown=ev=>{
     if(ev.button!==0||!ev.isPrimary)return
     const {x,y}=n.board||n
     const ratio=scene.width/viewport.firstChild.getBoundingClientRect().width
     let moved=false
     g.setPointerCapture(ev.pointerId)
     g.onpointermove=p=>{
      const dx=p.clientX-ev.clientX,dy=p.clientY-ev.clientY
      if(!moved&&Math.hypot(dx,dy)<5)return
      moved=true
      g.setAttribute('transform',`translate(${x+30+dx*ratio} ${y+60+dy*ratio})`)
     }
     g.onpointercancel=()=>{g.onpointermove=null;draw()}
     g.onpointerup=p=>{
      g.onpointermove=null
      if(!moved)return
      const snap=v=>Math.min(10000,Math.max(0,Math.round(v/10)*10))
      const next={x:snap(x+(p.clientX-ev.clientX)*ratio),y:snap(y+(p.clientY-ev.clientY)*ratio)}
      if(!graph.nodes.some(other=>{
       if(other===n||!!other.board!==!!n.board)return false
       const pos=other.board||other
       return Math.abs(pos.x-next.x)<175&&Math.abs(pos.y-next.y)<85
      })){
       Object.assign(n.board||n,next)
       mark()
      }
      draw()
     }
    }
   }
  }
  if(viewport.firstChild){
   const ratio=zoom||(image?1:Math.max(1,Math.min(860,scene.width)/Math.max(1,viewport.clientWidth)))
   viewport.firstChild.style.width=(ratio*100)+'%'
  }
  viewport.scrollTo(...scroll)
 }
 function download(content,extension){
  const a=document.createElement('a')
  a.href=URL.createObjectURL(new Blob([content],{type:'application/octet-stream'}))
  a.download=key+'-'+scope+'-v'+saved.version+extension
  a.click()
  setTimeout(()=>URL.revokeObjectURL(a.href),30000)
 }
 async function importSvg(input){
  const file=input.files[0]
  input.value=''
  if(!file||archived)return
  try{
   if(file.size>1024*1024)throw Error(graphText("SVG 不能超过 1 MiB"))
   const source=await file.text()
   if(/<!ENTITY|<(?:[\w.-]+:)?script\b|\son\w+\s*=|<\?xml-stylesheet/i.test(source))throw Error(graphText("请使用不含脚本的 SVG"))
   const img=new Image()
   img.src='data:image/svg+xml;charset=utf-8,'+encodeURIComponent(source)
   await img.decode()
   if(!active()||(graph.artwork?.[scope]&&!confirm(graphText("替换当前视图的 SVG 快照？"))))return
   graph.artwork??={}
   graph.artwork[scope]=source
   showData=false;zoom=1
   mark();draw()
  }catch(err){if(active())q('output').textContent=err.name==='EncodingError'?graphText("无法读取 SVG 图像"):err.message}
 }
 function draw(){
  const visible=x=>x.stage==='both'||x.stage===scope
  const nodes=graph.nodes.filter(visible),ids=new Set(nodes.map(n=>n.id))
  const edges=graph.edges.filter(r=>visible(r)&&ids.has(r.from)&&ids.has(r.to))
  const width=Math.max(300,...nodes.map(n=>n.x+210)),height=Math.max(120,...nodes.map(n=>n.y+103))
  const panel=q('.graph-scene')
  const old=q('.graph-scroll')
  const scroll=[old?.scrollLeft||0,old?.scrollTop||0]
  q('.graph-count').textContent=`${nodes.length} ${graphText("个组件 ·")} ${edges.length} ${graphText("条关系 ·")} ${graph.hosts.length} ${graphText("台主机")}`
  const board=!deploying&&topologyDimension==='board'
  const grouped=!deploying&&!board&&topologyDimension!=='links'
  if(!deploying){
   for(const toggle of root.querySelectorAll('[data-dimension]'))toggle.setAttribute('aria-pressed',String(toggle.dataset.dimension===topologyDimension))
   q('.graph-zoom').hidden=grouped
   q('.art-actions').hidden=!board
   q('.graph-caption').textContent=''
  }
  const card=n=>editButton('nodes',graph.nodes.indexOf(n),`<strong>${e(n.name)}</strong><small>${e([n.mode,n.stack].filter(Boolean).join(' · '))}</small><code>${e(n.port)}</code><small>${e(n.unit)}</small>`)
  if(deploying){
   const unassigned=nodes.some(n=>!n.host)
   const hosts=unassigned?[...graph.hosts,{id:'',name:graphText("未分配")}]:graph.hosts
   panel.innerHTML=`<div class="graph-hosts">${hosts.map(h=>`<article>
   ${h.id?editButton('hosts',graph.hosts.indexOf(h),`<b>${e(h.name)} · ${e(h.role)}</b><small>${e([h.address,h.vpn].filter(Boolean).join(' · '))}</small>`):`<b>${graphText("未分配")}</b>`}
   ${nodes.filter(n=>n.host===h.id).map(card).join('')||`<p>${graphText("暂无组件")}</p>`}</article>`).join('')}</div>`
  }else if(board){
   renderBoard(panel,nodes,edges,scroll)
  }else if(grouped){
   panel.innerHTML=groupedArchitecture(nodes,topologyDimension,(n,html)=>editButton('nodes',graph.nodes.indexOf(n),html))
  }else{
   panel.innerHTML=`<div class="graph-scroll"><div style="width:${width*scale}px;height:${height*scale}px">
    <div class="graph-plane" style="transform:scale(${scale});width:${width}px;height:${height}px">
    <svg width="${width}" height="${height}" aria-hidden="true"><defs><marker id="arrowhead" markerWidth="7" markerHeight="7" refX="6" refY="3" orient="auto"><path d="M0 0L6 3L0 6Z" fill="#627fc3"/></marker></defs>
    <g>${graphLinks(nodes,edges)}</g></svg>
    ${nodes.map(n=>`<div style="left:${n.x}px;top:${n.y}px">${editButton('nodes',graph.nodes.indexOf(n),`<strong>${e(n.name)}</strong><small>${e(hostName(n.host))} · ${e(n.mode||graphScope[n.stage])}</small>`)}</div>`).join('')}
    </div></div></div>`
   q('.graph-scroll').scrollTo(...scroll)
   const cards=panel.querySelectorAll('.graph-plane button')
   function highlight(id){
    const adjacent=new Set([id])
    const descriptions=[]
    panel.querySelectorAll('.graph-plane g path').forEach((path,index)=>{
     const {from,to,label}=edges[index]
     const linked=id===from||id===to
     if(linked){
      adjacent.add(from);adjacent.add(to)
      descriptions.push(`${name(from)} → ${name(to)} · ${label}`)
     }
     path.classList.toggle('graph-muted',!!id&&!linked)
     path.classList.toggle('graph-highlight',linked)
    })
    for(const c of cards)c.classList.toggle('graph-muted',!!id&&!adjacent.has(graph.nodes[c.dataset.index].id))
    q('.graph-caption').textContent=descriptions.join('　/　')
   }
   for(const card of cards){
    const item=graph.nodes[card.dataset.index]
    card.title=[item.name,item.stack,item.port].filter(Boolean).join(' · ')
    card.onmouseenter=card.onfocus=()=>highlight(item.id)
    card.onmouseleave=card.onblur=()=>highlight(null)
    if(!archived)drag(card,nodes,edges)
   }
  }
  if(!nodes.length&&!panel.querySelector('img'))panel.insertAdjacentHTML('afterbegin',`<p>${graphText("当前视图暂无组件。先添加主机和组件，再连接它们。")}</p>`)
  q('.graph-relations').innerHTML=edges.map(r=>editButton('edges',graph.edges.indexOf(r),
   `${e(name(r.from))} → ${e(name(r.to))}<small>${e(r.label)}</small>`)).join('')||`<small>${graphText("暂无关系")}</small>`
 }
 function drag(card,nodes,edges){
  card.onpointerdown=ev=>{
   if(ev.button!==0||!ev.isPrimary)return
   const n=graph.nodes[Number(card.dataset.index)],start={x:n.x,y:n.y}
   let moved=false
   card.setPointerCapture(ev.pointerId)
   card.onpointermove=p=>{
    const dx=p.clientX-ev.clientX,dy=p.clientY-ev.clientY
    if(!moved&&Math.hypot(dx,dy)<6)return
    moved=true
    n.x=Math.max(0,Math.min(10000,Math.round(start.x+dx/scale)))
    n.y=Math.max(0,Math.min(10000,Math.round(start.y+dy/scale)))
    card.parentElement.style.left=n.x+'px'
    card.parentElement.style.top=n.y+'px'
    q('.graph-plane g').innerHTML=graphLinks(nodes,edges)
   }
   card.onlostpointercapture=()=>{
    card.onpointermove=null
    if(!moved)return
    if(graph.nodes.some(other=>other!==n&&Math.abs(other.x-n.x)<178&&Math.abs(other.y-n.y)<74))Object.assign(n,start)
    else mark()
    draw()
   }
  }
 }
 function edit(kind,i){
  const item=graph[kind][i]||{}
  const field=(k,label,max=60)=>`<label>${label}<input name="${k}" value="${e(item[k]||'')}" maxlength="${max}" ${k==='name'||k==='label'?'required':''}></label>`
  const select=(k,label,list)=>`<label>${label}<select name="${k}">${options(list,item[k]??(k==='stage'&&scope==='target'?'target':''))}</select></label>`
  const endpoints=graph.nodes.map(n=>[n.id,n.name])
  const category=(k,label)=>{
   const list=[...new Set(graph.nodes.map(n=>n[k]).filter(Boolean))]
   return `<label>${label}<input name="${k}" value="${e(item[k]||'')}" list="graph-${k}" maxlength="48" placeholder="${graphText("选择或输入")}">
    <datalist id="graph-${k}">${list.map(v=>`<option value="${e(v)}"></option>`).join('')}</datalist></label>`
  }
  const stage=select('stage',graphText("显示范围"),Object.entries(graphScope))
  const fields={
   hosts:field('name',graphText("主机名"))+field('role',graphText("职责"),100)+field('address',graphText("地址"),120)+field('vpn',graphText("网络 / VPN"),80),
   nodes:field('name',graphText("组件名"))+select('host',graphText("部署主机"),[['',graphText("未分配")],...graph.hosts.map(h=>[h.id,h.name])])+stage+
    category('layer',graphText("架构层（数字前缀排序）"))+category('application',graphText("所属应用"))+category('capability',graphText("功能"))+
    `<label>${graphText("主图分区（留空仅在明细显示）")}<input name="frame" maxlength="48" value="${e(item.board?.group||'')}" list="arch-frames">
    <datalist id="arch-frames">${[...new Set(graph.nodes.map(n=>n.board?.group).filter(Boolean))].map(s=>`<option value="${e(s)}"></option>`).join('')}</datalist></label>`+
    field('mode',graphText("运行方式"),40)+field('stack',graphText("说明 / 技术栈"),180)+field('port',graphText("端口 / 映射"),180)+field('unit',graphText("服务单元"),120),
   edges:select('from',graphText("来源"),endpoints)+select('to',graphText("去向"),endpoints)+field('label',graphText("关系说明"),48)+stage
  }
  const form=q('.graph-editor')
  const related=kind==='nodes'&&i>=0?graph.edges.filter(r=>(r.from===item.id||r.to===item.id)&&
   (r.stage===scope||r.stage==='both')&&[r.from,r.to].every(id=>graph.nodes.some(n=>n.id===id&&(n.stage===scope||n.stage==='both')))):[]
  form.innerHTML=`<fieldset ${archived?'disabled':''}>${fields[kind]}</fieldset>
   ${related.length?`<div class="arch-related"><b>${graphText("直接关联")}</b>${related.map(r=>`<div>${e(name(r.from))} → ${e(name(r.to))} · ${e(r.label)}</div>`).join('')}</div>`:''}
   <div class="graph-bar">${archived?graphText("历史版本只读"):`<button class="primary">${graphText("应用修改")}</button>`}
   ${i>=0&&!archived?button('remove',graphText("移除")):''}${button('cancel',graphText("关闭"))}<span role="alert"></span></div>`
  form.hidden=false
  const fail=m=>form.querySelector('span').textContent=m
  if(!archived&&i>=0)form.querySelector('[data-op=remove]').onclick=()=>{
   if(kind==='hosts'&&graph.nodes.some(n=>n.host===item.id))return fail(graphText("请先迁移主机上的组件"))
   if(kind==='nodes'&&graph.edges.some(r=>r.from===item.id||r.to===item.id))return fail(graphText("请先移除相关连线"))
   if(confirm(graphText("从图中移除该记录？保存后生效。"))){
    graph[kind].splice(i,1)
    form.hidden=true
    mark();draw()
   }
  }
  form.onsubmit=event=>{
   event.preventDefault()
   if(archived)return
   const values=Object.fromEntries([...new FormData(form)].map(([k,v])=>[k,v.trim()]))
   if(kind==='edges'&&(!values.from||!values.to||values.from===values.to))return fail(graphText("请选择两个不同组件"))
   if(kind!=='edges'&&(!values.name||graph[kind].some((x,j)=>j!==i&&x.name.toLowerCase()===values.name.toLowerCase())))return fail(graphText("名称为空或重复"))
   if(kind==='nodes'){
    if(values.frame){
     const frames=graph.nodes.map(n=>n.board).filter(Boolean)
     const last=frames.filter(f=>f.group===values.frame).at(-1)
     const x=last?last.x+264:40,y=last?.y??78
     const free=!frames.some(f=>Math.abs(f.x-x)<210&&Math.abs(f.y-y)<155)
     values.board={...(item.board||(free?{x,y}:{x:40,y:Math.max(...frames.map(f=>f.y))+222})),group:values.frame}
    }else delete item.board
    delete values.frame
   }
   if(i<0){
    if(kind!=='edges')values.id=crypto.randomUUID()
    if(kind==='nodes')Object.assign(values,freePosition(graph.nodes))
    graph[kind].push(values)
   }else Object.assign(item,values)
   form.hidden=true
   mark();draw()
  }
  form.scrollIntoView({block:'nearest'})
  form.querySelector('input,select')?.focus()
 }
 root.innerHTML=`<div class="line"><h2>${deploying?graphText("部署分布"):scope==='now'?graphText("当前架构"):graphText("目标架构")}</h2>
  ${deploying?'':`<div class="arch-perspectives" role="group" aria-label="${graphText("架构视角")}">${Object.entries(groupDimensions).map(([k,label])=>`<button data-dimension="${k}" type="button">${label}</button>`).join('')}</div>`}
  <select aria-label="${graphText("切换项目")}" data-project>${options(saved.projects.map(p=>[p.key,p.name]),key)}</select></div>
  <div class="graph-bar">
  ${button('past',graphText("上版"),saved.version<2)}<b>v${saved.version}</b>${button('next',graphText("下版"),!archived)}
  ${button('refresh',graphText("最新"))}<small>${saved.at?new Date(saved.at).toLocaleString(globalThis.workbenchLocale||'zh-CN'):graphText("尚未保存")}</small>
  ${deploying?`<select aria-label="${graphText("部署范围")}" data-scope><option value="now">${graphText("当前")}</option><option value="target">${graphText("目标")}</option></select>`:
   `<span class="graph-zoom">${button('smaller',graphText("缩小"))+button('bigger',graphText("放大"))+button('fit',graphText("适配宽度"))}</span>`}
  <small class="graph-count"></small></div>
  ${archived?`<p>${graphText("历史版本只读。恢复后将创建一个新版本。")}</p>`:''}
  <div class="graph-bar">${archived?button('restore',graphText("恢复此版")):button('hosts',graphText("＋ 主机"))+button('nodes',graphText("＋ 组件"))+button('edges',graphText("＋ 连线"))+button('save',graphText("保存版本"),true)}
  <span class="art-actions" hidden></span><input type="file" accept=".svg,image/svg+xml" hidden>
  <output aria-live="polite"></output></div>
  <form class="graph-editor" hidden></form><div class="graph-scene"></div><p class="graph-caption" aria-live="polite"></p>
  <details class="graph-connections"><summary>${graphText("连线清单 · 查看与编辑")}</summary><div class="graph-relations"></div></details>
  ${key==='uwork4-console'&&!window.uworkLocal?noteLink(deploying?'07-uwork4 物理部署':mode==='now'?'03-当前架构':'04-目标架构','打开设计说明'):''}`
  q('[data-project]').onchange=ev=>{if(leave())read(ev.target.value);else ev.target.value=key}
  if(deploying)q('[data-scope]').onchange=ev=>{scope=ev.target.value;draw()}
  q('input[type=file]').onchange=ev=>importSvg(ev.target)
  root.onclick=async ev=>{
   const b=ev.target.closest('button,[data-kind]')
   if(!b||!active())return
   if(b.dataset.dimension){topologyDimension=b.dataset.dimension;draw();return}
   if(b.dataset.kind)return edit(b.dataset.kind,Number(b.dataset.index))
   const op=b.dataset.op
   if(!op)return
   if(op==='export')return download(drawioSource(scene),'.drawio')
   if(op==='original')return download(graph.artwork[scope],'.svg')
   if(op==='import')return q('input[type=file]').click()
   if(op==='clear'){
    if(confirm(graphText("移除这个视图的 SVG 快照？动态架构数据将保留。"))){
     delete graph.artwork[scope]
     mark();draw()
    }
    return
   }
   if(op==='dynamic'||op==='static'){showData=op==='dynamic';zoom=1;draw();return}
   if(['hosts','nodes','edges'].includes(op))return edit(op,-1)
   if(op==='cancel'){q('form').hidden=true;return}
   if(['past','next','refresh'].includes(op)){
    if(leave())read(key,op==='refresh'?undefined:saved.version+(op==='past'?-1:1))
   }else if(['smaller','bigger','fit'].includes(op)){
    if(topologyDimension==='board'){
     const current=parseFloat(q('.arch-board').firstChild?.style.width||'100')/100
     zoom=op==='fit'?1:Math.max(.5,Math.min(6,current+(op==='bigger'?.25:-.25)))
    }
    else scale=op==='fit'?Math.min(1,q('.graph-scroll').clientWidth/q('.graph-plane').offsetWidth):Math.max(.25,Math.min(2,scale+(op==='bigger'?.15:-.15)))
    draw()
   }else if(op==='restore'||op==='save'){
    if(!q('form').hidden){q('output').textContent=graphText("请先应用或关闭编辑表单");return}
    if(archived&&!confirm(graphText("将此图保存为新的最新版本？")))return
    root.inert=true
    try{
     await projectsApi({action:'saveTopology',key,version:saved.latest,graph})
     if(active())await read()
    }catch(error){if(active())q('output').textContent=error.message}
    finally{root.inert=false}
   }
  }
  draw()
}
