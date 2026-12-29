async function loadNotes(root,ref){
 const request=async body=>{
  const r=await fetch('./knowledge',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)})
  const value=await r.json()
  if(!r.ok)throw Error(ui(value.error))
  return value
 }
 try{
  const {enabled,paths,vaultName,truncated}=await request({})
  if(!enabled){
   root.textContent=ui("知识库尚未启用。在本机 workbench.json 中设置 knowledgeDir 并重启，即可浏览 Markdown 文件。")
   return
  }
  let path=decodeURIComponent(ref||'')
  if(vaultName&&path.startsWith(vaultName+'/')&&!paths.includes(path)&&!paths.includes(path+'.md'))path=path.slice(vaultName.length+1)
  if(path&&!/\.md$/i.test(path))path+='.md'
  root.innerHTML=`<aside><label>${ui("按路径搜索")}<input type="search" placeholder="${ui("输入文件名或目录")}"></label><small></small><div></div></aside><article><div class="line"><h2></h2></div><pre></pre></article>`
  const input=root.querySelector('input'),list=root.querySelector('aside div')
  function filter(){
   const query=input.value.trim().toLowerCase()
   const shown=paths.filter(p=>p.toLowerCase().includes(query))
   root.querySelector('small').textContent=shown.length+ui(" 篇")+(truncated?ui(" · 目录已截断"):'')
   list.innerHTML=shown.map(p=>noteLink(p,p.replace(/\.md$/i,''))).join('')
   for(const a of list.children)if(a.hash==='#knowledge/'+encodeURIComponent(path))a.setAttribute('aria-current','page')
  }
  input.oninput=filter
  filter()
  const body=root.querySelector('pre')
  if(!path){
   body.textContent=paths.length?ui("选择一篇笔记查看原文。"):ui("目录中暂无 Markdown 文件。")
   return
  }
  root.querySelector('h2').textContent=path
  try{
   const note=await request({path})
   if(!note.path)throw Error(ui("知识库未启用"))
   body.textContent=note.text
   if(vaultName){
    const link=document.createElement('a')
    link.className='link'
    link.textContent=ui("在 Obsidian 打开 ↗")
    link.href='obsidian://open?vault='+encodeURIComponent(vaultName)+'&file='+encodeURIComponent(path)
    root.querySelector('.line').append(link)
   }
  }catch(err){body.textContent=err.message}
 }catch(err){root.textContent=err.message}
}
