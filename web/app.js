window.uworkLocal=true
const $=s=>document.querySelector(s)
const data={revision:'local'},dialog=$('dialog')
const escapeText=value=>String(value).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
const noteLink=(file,label)=>'<a class="link" href="#knowledge/'+encodeURIComponent(file)+'">'+escapeText(label)+'</a>'
const selfHosted=document.body.dataset.hosted==='true'
const heading=title=>'<div class="heading"><h1>'+title+`</h1><small>${selfHosted?"uwork4 · MySQL":ui("本地工作区")}</small></div>`
let page
function showLocal(){
 const [tab,sub]=location.hash.slice(1).split('/')
 page=selfHosted&&tab==='connections'?'connections':['setup','agents','arch','knowledge','observations'].includes(tab)?tab:'inbox'
 const active=page==='arch'?'#arch/'+sub:'#'+page
 for(const link of document.querySelectorAll('nav a')){
  if(link.hash===active)link.setAttribute('aria-current','page')
  else link.removeAttribute('aria-current')
 }
 const view=$('#view')
 if(page==='connections'){
  showConnections(view)
 }else if(page==='setup'){
  showBootstrap(view)
 }else if(page==='observations'){
  view.innerHTML=heading(ui("运行观测"))+`<section id="observations">${ui("读取回执…")}</section>`
  showObservations($('#observations'))
 }else if(page==='knowledge'){
  view.innerHTML=heading(ui("项目知识库"))+`<section id="notes">${ui("读取目录…")}</section>`
  loadNotes($('#notes'),sub)
 }else if(page==='agents'){
  view.innerHTML=heading(ui("Agent 管理"))+`<div id="agent-view">${ui("读取版本…")}</div>`
  loadAgents($('#agent-view'),sub)
 }else if(page==='inbox'){
  view.innerHTML=projectBoard()
  loadProjects(sub,topologyProject===defaultProject?'':topologyProject)
 }else{
  const selected=$('#portfolio')?.value
  view.innerHTML='<section id="topology"></section>'
  loadTopology($('#topology'),sub,selected||topologyProject)
 }
}
window.addEventListener('hashchange',showLocal)
showLocal()
