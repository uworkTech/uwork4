// Repository metadata is operator-configured. The browser never runs Git.
function mountGitea(root,repositories){
 if(!repositories?.length)return
 const t=(zh,en)=>globalThis.workbenchLocale==='en'?en:zh
 const section=document.createElement('section')
 section.className='boot-card forge-catalog'
 section.innerHTML='<div class="boot-row"><h2>Gitea · '+repositories.length+'</h2>'+
  '<input type="search" aria-label="Gitea" placeholder="'+t('搜索组织或仓库','Filter repositories')+'"></div>'+
  '<div class="forge-repos"></div>'
 const input=section.querySelector('input'),list=section.querySelector('.forge-repos')
 function draw(){
  const q=input.value.trim().toLowerCase()
  list.replaceChildren()
  for(const {repo,url,remote} of repositories){
   if(!repo.toLowerCase().includes(q))continue
   const row=document.createElement('div')
   row.className='boot-links'
   for(const [text,href] of [[repo,url],['PR ↗',url+'/pulls']]){
    const a=document.createElement('a')
    a.textContent=text
    a.href=href
    a.target='_blank'
    a.rel='noreferrer'
    row.append(a)
   }
   const copy=document.createElement('button')
   copy.textContent=t('复制克隆地址','Copy clone URL')
   copy.onclick=async()=>{
    try{await navigator.clipboard.writeText(remote);copy.textContent=t('已复制','Copied')}
    catch{copy.textContent=remote}
   }
   row.append(copy)
   list.append(row)
  }
  if(!list.children.length)list.textContent=t('没有匹配的仓库','No matching repositories')
 }
 input.oninput=draw
 draw()
 root.append(section)
}
