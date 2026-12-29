const ui=globalThis.workbenchText??(value=>value)
function projectBoard(){
 return heading(ui("需求池"),`<span class="stamp">${ui("读取最新记录 · 独立于工程快照")}</span>`)+`
 <section id="projects"><div class="pmbar">
 <button class="primary" data-inbox="req">${ui("＋ 提需求")}</button>
 <button data-inbox="mark">${ui("圈选反馈")}</button><button data-inbox="history">${ui("我的反馈")}</button>
 <a class="link" href="#arch/deploy">${ui("物理部署图 ↗")}</a><button id="refresh">${ui("刷新")}</button></div>
 <p class="muted">${ui("填写验收标准并保存为「已排期」。在工单中更新进度，查看完整对话。")}</p>
 <div id="requests" role="status">${ui("正在读取需求…")}</div></section>`
}
document.addEventListener('click',event=>{
 const target=event.target.closest('button[data-inbox]')
 if(!target)return
 if(dialog.open)dialog.close()
 const extra={capability:target.dataset.capability||'',revision:data.revision,page,...projectContext()}
 if(target.dataset.inbox==='mark')selectRegion(extra)
 else ticketDialog(target.dataset.inbox,extra,target.dataset.thread)
})
function reviewMarkup(r){
 const e=value=>escapeText(String(value))
 const label=status=>({OPEN:'待审阅',MERGED:'已合并',APPROVED:'已批准',DISCARDED:'已关闭',REQUESTED_FOR_CHANGES:'要求修改',SUCCESSFUL:'通过',FAILED:'失败',RUNNING:'运行中',WAITING:'等待中'})[status]||status
 const time=at=>new Date(at).toLocaleString(globalThis.workbenchLocale||'zh-CN',{hour12:false})
 const build=(name,b)=>b?`<span>${name} #${Number(b.number)} · ${e(label(b.status))} <code>${e(b.sha.slice(0,10))}</code></span>`:''
 function renderDiff(change){
  let before=0,after=0
  const diff=change.diff?.split('\n').map(line=>{
   const hunk=line.match(/^@@ -(\d+)(?:,\d+)? \+(\d+)/)
   let style='',left='',right=''
   if(hunk){before=Number(hunk[1]);after=Number(hunk[2]);style='range'}
   else if(line.startsWith('+')){style='plus';right=after++}
   else if(line.startsWith('-')){style='minus';left=before++}
   else if(line.startsWith(' ')){left=before++;right=after++}
   return `<div class="${style}"><i>${left}</i><i>${right}</i><span>${e(line)}</span></div>`
  }).join('')
  return `<details open><summary>${e(change.file)} <b>+${Number(change.added)} −${Number(change.removed)}</b></summary>
   ${diff?`<div class="patch">${diff}</div>`:'<p>差异过大或非文本文件，请到内网查看。</p>'}</details>`
 }
 return `<div class="pmbar"><strong>PR #${Number(r.pr)} · ${e(label(r.status))}</strong>${e(r.title)}</div>
  <small>代码审阅快照 · ${time(r.at)} · ${e(r.base.slice(0,10))} → ${e(r.sha.slice(0,10))}</small>
  ${r.summary?`<details class="review-summary"><summary>会话摘要 · ${e(r.risk.level)} · ${e(r.risk.reason)}</summary><pre>${e(r.summary)}</pre><button class="link" data-copy-summary>复制摘要</button></details>`:''}
  <div class="pmbar">${build('PR 检查',r.ci)}${build('main 构建',r.main)}</div>
  <p>${r.reviews.map(v=>`审阅人 #${Number(v.user)} · ${e(label(v.status))} · ${time(v.at)}`).join('<br>')||'暂无审批记录'}</p>
  ${r.audit?.length?`<details><summary>审批记录 · ${r.audit.length}</summary>${r.audit.map(a=>`<small>PR #${Number(a.pr)} · ${e((a.sha||'').slice(0,10))} · 审阅人 #${Number(a.user)} · ${e(label(a.status))} · ${time(a.date||a.at)}</small>`).join('')}</details>`:''}
  ${r.head!==r.sha?'<p>PR 源分支有更新，当前快照无法展示最新差异。</p>':r.changes.map(renderDiff).join('')}`
}
async function openReview(section){
 const panel=section.querySelector('.review-panel')
 panel.textContent='正在读取代码差异…'
 try{
  const res=await fetch('./inbox/review/'+encodeURIComponent(section.dataset.review))
  if(!res.ok)throw Error(res.status===401?'请重新登录':'审阅快照尚未就绪，请稍后重新展开')
  panel.innerHTML=reviewMarkup(await res.json())
  const copy=panel.querySelector('[data-copy-summary]')
  if(copy)copy.onclick=async()=>{
   try{await navigator.clipboard.writeText(panel.querySelector('pre').textContent);copy.textContent='已复制'}
   catch{copy.textContent='请手动选择上方文字'}
  }
 }catch(err){panel.textContent=err.message}
}
async function projectsApi(input){
 const options=input?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(input)}:{}
 const res=await fetch('./inbox/board',options)
 const data=await res.json()
 if(!res.ok)throw Error(ui(data.error)||ui("请求失败"))
 return data
}
function linkedRequests(id,items){
 const linked=items.filter(t=>t.capability===id&&t.kind==='requirement')
 if(!linked.length)return ''
 const accepted=linked.filter(t=>t.stage==='已验收').length
 return `<h3>近期关联需求 · 已验收 ${accepted}/${linked.length}</h3>`+linked.map(t=>{
  const status=t.blockers?.length&&t.stage!=='已验收'?'等待前置验收':t.stage
  return `<a class="link" href="#inbox/${encodeURIComponent(t.id)}">${escapeText(status)} · ${escapeText(t.title)} ↗</a>`
 }).join('<br>')
}
async function loadLinkedRequests(id,target){
 try{
  const {items}=await projectsApi()
  if(target.isConnected)target.innerHTML=linkedRequests(id,items)
 }catch{target.textContent='关联需求暂时无法读取'}
}
const defaultProject='uwork4-console'
function projectContext(){
 const select=$('#portfolio')
 const key=select?.value||defaultProject
 const option=select&&[...select.options].find(x=>x.value===key)
 return option?{projectKey:key,projectVersion:option.dataset.version}:{}
}
const itemProject=t=>t.projectKey||defaultProject
function projectEditor(p={}){
 const field=(k,label,len,optional=false)=>`<label>${label}<input name="${k}" maxlength="${len}" value="${escapeText(p[k]||'')}" ${optional?'':'required'} ${p.version&&['key','repo'].includes(k)?'readonly':''}></label>`
 return `<details class="project-edit"><summary>${p.version?ui("更新项目与设计"):ui("＋ 新建项目")}</summary>
 <form data-project="${p.version||0}">
 <div class="project-fields">
 ${field('key',ui("项目编号（英文短名）"),40)}${field('name',ui("项目名称"),60)}
 ${field('repo',ui("仓库路径（组织/项目）"),120)}${field('target',ui("目标版本与日期"),80)}
 ${field('knowledge',ui("知识库相对路径"),240,true)}${field('tools',ui("uwork4-tools 提交号（40 位）"),40,true)}</div>
 <label>${ui("架构与接口")}<textarea name="architecture" maxlength="2000">${escapeText(p.architecture||'')}</textarea></label>
 <label>${ui("功能设计与验收条件")}<textarea name="features" maxlength="2000">${escapeText(p.features||'')}</textarea></label>
 <div class="pmbar"><button class="primary">${p.version?ui("保存新版本"):ui("创建项目")}</button><output></output></div>
 </form></details>`
}
function designSummary(p){
 const e=escapeText
 return `<div class="project-spec"><b>${e(p.name)} ${ui("· 设计 v")}${p.version}</b> · ${e(p.target)}
 <small>${e(p.repo)} · ${p.key===defaultProject&&!window.uworkLocal?ui("看板开发"):p.delivery==='pr-only'?ui("独立项目开发 · 仅交付 PR"):window.uworkLocal?ui("可手动交付或通过命令行派发"):ui("手动交付，尚未绑定执行器")}</small>
 ${p.architecture?`<p>${ui("架构 ·")} ${e(p.architecture)}</p>`:''}
 ${p.features?`<p>${ui("功能 ·")} ${e(p.features)}</p>`:''}
 ${p.knowledge?`<p>${ui("知识 ·")} ${window.uworkLocal?noteLink(p.knowledge,p.knowledge):e(p.knowledge)}</p>`:''}
 ${p.tools?`<code>uwork4-tools @ ${e(p.tools)}</code>`:''}</div>`
}
function roleSummary(roles){
 if(!roles?.length)return `<small>${ui("无角色明细")}</small>`
 const labels={product:ui("产品"),architect:ui("架构"),developer:ui("开发"),reviewer:ui("审查"),release:ui("交付"),plan:ui("计划"),draft:ui("起草"),inspect:ui("复核")}
 const metric=(v,u)=>v==null?ui("未知"):Number(v).toLocaleString(globalThis.workbenchLocale)+u
 return `<details><summary>${ui("角色用量")}</summary>`+roles.map(r=>`<p>${escapeText(Object.hasOwn(labels,r.role)?labels[r.role]:r.role)} · ${metric(r.tokens,' Token')} · ${metric(r.wallMs==null?null:Math.round(r.wallMs/100)/10,ui(" 秒"))} ${ui("· 返工")} ${metric(r.reworks,ui(" 次"))} ${ui("· 工具")} ${metric(r.toolCalls,ui(" 次"))}</p>`).join('')+'</details>'
}
function runSummary(items){
 const runs=new Map()
 for(const t of items)for(const r of t.runs||[])runs.set(r.run,r)
 if(!runs.size)return ''
 const all=[...runs.values()]
 const tokens=all.filter(r=>Number.isSafeInteger(r.tokens)&&r.tokens>=0)
 const sum=tokens.reduce((s,r)=>s+r.tokens,0)
 return `<details class="run-summary"><summary>${window.uworkLocal?ui("外部回执"):'LoopForge'} · ${runs.size} ${ui("次运行 ·")} ${tokens.length?sum.toLocaleString(globalThis.workbenchLocale)+' Token':ui("用量未知")}${tokens.length!==runs.size?ui(" · 缺 ")+(runs.size-tokens.length)+ui(" 次记录"):''}</summary>
 ${all.map(r=>`<p><code>${escapeText(r.run)}</code> · ${escapeText(r.profile||ui("方案未知"))} · ${r.tokens==null?ui("用量未知"):Number(r.tokens).toLocaleString(globalThis.workbenchLocale)+' Token'}
 · ${r.wallMs==null?ui("用时未知"):(r.wallMs/1000).toFixed(1)+ui(" 秒")} · ${r.reworks==null?ui("返工未知"):ui("返工 ")+Number(r.reworks)+ui(" 次")}
 · ${r.toolCalls==null?ui("调用数未知"):Number(r.toolCalls)+ui(" 次工具调用")} · ${r.sessions?.length?r.sessions.length+ui(" 段会话"):ui("会话数未知")}
 · ${r.usd==null?ui("费用未知"):ui('报告费用')+' $'+Number(r.usd).toFixed(4)}${r.pr?' · PR #'+Number(r.pr):''}</p>${window.uworkLocal&&r.delivery?`<p>${r.agentRef?`${ui("指定")} <a class="link" href="#agents/${escapeText(r.agentRef)}">${escapeText(r.agentRef)}</a> · ${escapeText(r.executor)} · `:''}${ui("回报版本")} ${escapeText(r.revision)} ${ui("· 设计 v")}${Number(r.designVersion)} · ${r.review?`${ui("已核对")} ${escapeText(r.review.provider)} #${Number(r.review.number)} · <code title="${escapeText(r.review.head)}">${escapeText(r.review.head.slice(0,10))}</code>`:ui("手动导入 · 未核对提交")}${r.review?.oneDev?` · ${r.review.oneDev.status==='MERGED'?ui("已合并 · 主线"):ui("开放 · 预合并")} CI #${Number(r.review.oneDev.build)} ${ui("通过 · 批准")} ${Number(r.review.oneDev.approvals)} ${ui("人")}`:''} · <a class="link" href="${escapeText(r.delivery)}" target="_blank" rel="noreferrer">${ui("核对交付 ↗")}</a></p><p>${escapeText(r.summary)}</p>`:''}${roleSummary(r.roles)}`).join('')}</details>`
}
async function loadProjects(focusId,selected=''){
 const box=$('#requests')
 $('#refresh').onclick=()=>loadProjects($('#phase')?.value==='未验收需求'?'open':null,$('#portfolio')?.value)
 const e=escapeText
 const options=(values,current)=>values.map(v=>`<option value="${e(v)}" ${v===current?'selected':''}>${e(ui(v))}</option>`).join('')
 const priorities=['P0','P1','P2','P3','待定']
 const milestones=['待排期','M0','M1','M2','M3','M4','M5']
 const date=v=>new Date(v).toLocaleString(globalThis.workbenchLocale||'zh-CN',{hour12:false})
 try{
  const {items,stages,total,milestones:progress=[],projects=[],designs=[],agents=[]}=await projectsApi()
  globalThis.workbenchProjects?.(projects,designs)
  const registry=new Map(projects.map(p=>[p.key,p]))
  const choicesFor=key=>projects.map(p=>`<option value="${e(p.key)}" data-version="${p.version}" ${p.key===key?'selected':''}>${e(p.name)} · ${e(p.key)}</option>`).join('')
  function binding(t){
   const key=itemProject(t),p=registry.get(key)
   if(!p)return ''
   const locked=t.job||t.run||t.goal||t.stage==='已验收'
   const design=designs.find(d=>d.key===key&&d.version===t.projectVersion)
   return `<div class="pmbar"><label>${ui("所属项目")}<select name="projectKey" ${locked?'disabled':''}>${choicesFor(key)}</select></label>
   ${window.uworkLocal&&t.kind==='requirement'?agentPicker(agents,t,locked):''}
   ${design?`<details><summary>${ui("工单设计 v")}${design.version}</summary>${designSummary({...design,delivery:p.delivery})}</details>`:''}
   ${!locked&&design&&design.version!==p.version?`<label><input type="checkbox" name="latest">${ui("采用 v")}${p.version}</label>`:''}</div>`
  }
  if(focusId&&selected&&items.some(t=>t.id===focusId&&itemProject(t)!==selected))selected=''
  const byId=new Map(items.map(t=>[t.id,t]))
  const title=id=>e(byId.get(id)?.title||id)
  function prerequisites(t){
   if(t.kind!=='requirement')return ''
   const selected=t.dependencies||[]
   const choices=[...new Set([...selected,...items.filter(x=>x.kind==='requirement'&&x.id!==t.id&&itemProject(x)===itemProject(t)).map(x=>x.id)])]
   if(!choices.length)return ''
   const frozen=t.sources||(t.job||t.run)&&t.job?.state!=='blocked'
   return `<details class="prereqs"><summary>${ui("前置需求 ·")} ${selected.length} ${ui("项")}${frozen?ui(" · 执行中已锁定"):''}</summary>
    ${choices.map(id=>`<label><input type="checkbox" name="depends" value="${e(id)}" ${selected.includes(id)?'checked':''} ${frozen?'disabled':''}> ${title(id)} · ${e(ui(byId.get(id)?.stage)||ui("未加载"))}</label>`).join('')}</details>`
  }
  if(!box.isConnected)return
  items.sort((a,b)=>priorities.indexOf(a.priority)-priorities.indexOf(b.priority))
  box.innerHTML=`${projects.length?`<div class="project-strip"><div class="pmbar">
  <label>${ui("项目")} <select id="portfolio"><option value="">${ui("全部项目")}</option>${choicesFor(selected)}</select></label>${projectEditor()}</div>
  <div id="project-info"></div></div>`:''}
  <div class="milestones">${progress.map(m=>`<button data-mile="${e(m.name)}"><b>${e(ui(m.name))}</b> ${ui("· 已验收")} ${m.done}/${m.total}
     <progress value="${m.done}" max="${m.total}"></progress><small>${ui("阻塞")} ${m.blocked} ${ui("项")}</small></button>`).join('')}</div>
  ${total>items.length?`<small>${ui("里程碑统计仅含最近加载的需求")}</small>`:''}
  <div class="pmbar">
  <strong>${ui("共")} ${total} ${ui("条")}${total>items.length?ui(" · 显示最近 200 条"):''}</strong>
  <span id="match-count" aria-live="polite"></span>
  <select id="phase" aria-label="${ui("按阶段筛选")}">${options(['全部阶段','未验收需求',...stages],focusId==='open'?'未验收需求':'全部阶段')}</select>
  <select id="mile" aria-label="${ui("按里程碑筛选")}">${options(['全部里程碑',...milestones])}</select>
  <input id="keyword" type="search" placeholder="${ui("搜索标题、能力、负责人或目标编号")}" aria-label="${ui("搜索需求（支持目标编号）")}">
  </div><div id="tickets"></div>`
  const selector=$('#portfolio')
  function showProject(){
   const p=registry.get(selector.value)
   $('#project-info').innerHTML=p?designSummary(p)+projectEditor(p):''
   for(const form of box.querySelectorAll('form[data-project]'))form.onsubmit=async ev=>{
    ev.preventDefault()
    const fields=Object.fromEntries(new FormData(form))
    const button=form.querySelector('button')
    button.disabled=true
    try{
     await projectsApi({...fields,action:'saveProject',version:Number(form.dataset.project)})
     if(form.isConnected)await loadProjects(null,fields.key)
    }catch(err){button.disabled=false;form.querySelector('output').textContent=err.message}
   }
   box.querySelector('.milestones').hidden=!!p
   if(p){
    const cards=items.filter(t=>itemProject(t)===p.key&&t.kind==='requirement')
    $('#project-info').insertAdjacentHTML('beforeend',`<small>${ui("已加载需求 · 已验收")} ${cards.filter(t=>t.stage==='已验收').length}/${cards.length}</small>`+runSummary(cards))
   }
  }
  if(selector){
   showProject()
   selector.onchange=()=>{showProject();draw()}
  }
  function draw(){
   const query=$('#keyword').value.trim().toLowerCase()
   const prMatch=query.match(/^(?:pr\s*)?#(\d+)$/)
   const pr=prMatch?Number(prMatch[1]):NaN
   const list=items.filter(t=>(!selector?.value||selector.value===itemProject(t))&&($('#phase').value==='未验收需求'?t.kind==='requirement'&&t.stage!=='已验收':!$('#phase').selectedIndex||$('#phase').value===t.stage)&&
    (!$('#mile').selectedIndex||$('#mile').value===t.milestone)&&
    ([t.title,t.messagePreview,t.owner,t.labels,t.id].join(' ').toLowerCase().includes(query)||
     String(t.goal??'').trim().toLowerCase().includes(query)||
     Number.isSafeInteger(pr)&&t.job?.pr===pr))
   const waiting=list.filter(t=>t.job?.state==='waiting')
   const blocked=waiting.filter(t=>t.blockers?.length>0).length
   const workOrders=list.filter(t=>String(t.goal??'').trim()&&/^[1-9]\d*-[1-9]\d*$/.test(String(t.slot??'')))
   const accepted=workOrders.filter(t=>t.stage==='已验收').length
   $('#match-count').textContent=`${ui("匹配")} ${list.length} ${ui("条")}`+(workOrders.length?` ${ui("· 工单已验收")} ${accepted}/${workOrders.length}`:'')+(waiting.length?` · 待接续 ${waiting.length} 条（等前置 ${blocked}，等空闲 ${waiting.length-blocked}）`:'')
   $('#tickets').innerHTML=list.map(t=>{
    const slot=String(t.slot||'').match(/^(?:plan-([1-9]\d*)|([1-9]\d*)-([1-9]\d*))$/)
    const round=slot?(slot[1]?`第 ${slot[1]} 轮拆解`:`第 ${slot[2]} 轮第 ${slot[3]} 项工单`):''
    const rolloutStatus=t.stage==='已验收'&&t.rollout?.outcome==='passed'?'自动验收通过'
     :t.stage==='阻塞'&&t.rollout?.outcome==='reverted'?'已回滚'
     :t.stage==='阻塞'&&t.rollout?.outcome==='refused'?'未切换':''
    const personal=t.job?.mode==='private'
    const revise=personal&&t.stage==='待验收'
    const dispatch=!window.uworkLocal&&itemProject(t)===defaultProject
    const project=registry.get(itemProject(t))
    const projectJob=project?.delivery==='pr-only'&&t.projectVersion
    const fresh=dispatch&&!t.job&&!t.run&&t.stage==='已排期'
    const waiting=t.job?.state==='waiting'
    const retry=t.job?.state==='blocked'
    const startable=dispatch&&!t.blockers?.length&&t.kind==='requirement'
    const progress=t.stage==='已验收'&&t.job?.state==='published'
     ?'已验收'+(typeof t.job.release==='string'&&t.job.release?' · 发布版本 '+t.job.release.slice(0,8):'')
     :t.progress
    return `
    <details class="request-card" ${focusId===t.id?'open':''}>
     <summary><span class="phase" data-phase="${e(t.stage)}">${e(ui(t.stage))}</span>
      <span><b>${e(t.title)}</b>${projects.length?`<small>${e(registry.get(itemProject(t))?.name||itemProject(t))}${t.projectVersion?` ${ui("· 设计 v")}${t.projectVersion}`:''}</small>`:''}<small>${t.kind==='requirement'?ui("需求"):ui("反馈")} · ${e(t.labels||date(t.createdAt))}${waiting&&!['运行中','已验收'].includes(t.stage)?` ${ui("· 接续中 ·")} ${t.blockers?.length>0?ui("等待前置验收"):ui("等待执行空闲")}`:''}</small>${t.goal?`<small>${ui("目标：")}${e(String(t.goal))}${round?` · ${e(round)}`:''}</small>`:''}${rolloutStatus?`<small>${rolloutStatus}</small>`:''}</span>
      <span>${e(ui(t.priority))} · ${e(ui(t.milestone))} · ${e(t.owner||ui("待认领"))}</span></summary>
     <p>${e(t.messagePreview)}</p>
     ${runSummary([t])}
     ${window.uworkLocal&&t.kind==='requirement'&&['已排期','开发中'].includes(t.stage)&&t.note?.trim()&&!t.blockers?.length?
      `<div class="pmbar" data-handover="${e(t.id)}"><button class="link">${ui("导出任务 JSON")}</button>
       <details><summary>${ui("命令行派发")}</summary>
       <p>${ui("在本地安装目录运行，先检查项目与工具配置。")}</p>
       <pre>bun dispatch.ts plan ${e(t.id)} ${Number(t.version)}
bun dispatch.ts run ${e(t.id)} ${Number(t.version)}</pre>
       <small>${ui("运行中或回读失败时将 run 换成 resume。完成后刷新本页。")}</small></details>
       <label>${ui("导入回执")}<input type="file" accept=".json"></label><output role="status"></output></div>`:''}
     ${t.blockers?.length?`<p class="blocked-note">${ui("等待前置需求验收 ·")} ${t.blockers.map(id=>`<a class="link" href="#inbox/${e(id)}">${title(id)}</a>`).join('、')}</p>`:''}
     ${progress?`<p class="run">${e(progress)}</p>`:''}
     ${t.sources?.length?`<p>已使用前置正文 · ${t.sources.map(s=>`<a class="link" href="#inbox/${e(s.id)}">${title(s.id)} · 第 ${s.attempt} 轮</a>`).join('、')}</p>`:''}
     ${personal&&!waiting?`<p class="muted">自主任务 · 第 ${t.job.attempt} 轮 · ${t.job.tokens==null?'用量待确认':Number(t.job.tokens).toLocaleString(globalThis.workbenchLocale)+' tokens'}</p>
      ${t.feedback?`<p>修改意见 · ${e(t.feedback)}</p>`:''}
      ${t.result?`<section class="task-result"><h3>${t.result.attempt===t.job.attempt?'交付正文':'上一稿'} · 第 ${t.result.attempt} 轮</h3>
      <div>${e(t.result.draft)}</div><details><summary>查看计划和审查依据</summary><div>${e(t.result.plan)}</div><div>${e(t.result.inspect)}</div></details></section>`:''}`:''}
     <div class="pmbar">
      ${t.job?.state==='ready'?'<button class="primary" data-publish="'+e(t.id)+'">发布已合并版本</button>':''}
      ${startable&&(fresh||personal&&(retry||revise))?`<button class="primary" data-mode="private" data-start="${e(t.id)}">${revise?'退回修改':retry?'重新执行自主任务':'发起自主任务'}</button>`:''}
      ${projectJob&&!t.blockers?.length&&t.kind==='requirement'&&(retry||!t.job&&!t.run&&t.stage==='已排期')?`<button data-start="${e(t.id)}">${retry?'重新开发':'发起项目开发'} · 仅 PR</button>`:''}
     ${startable&&(fresh||retry&&!personal)?`<button data-start="${e(t.id)}">${retry?'重新开发':'发起看板开发'}</button>`:''}
      ${waiting?`<button data-queue="${e(t.id)}">取消接续</button>`:''}
      ${fresh&&t.kind==='requirement'?`<details><summary>安排自动接续</summary>
       <p>按已保存的要求，等前置需求全部验收且执行空闲后开始。开始前可取消。</p>
       <div class="pmbar"><button data-queue="${e(t.id)}" data-mode="private">接续自主任务</button>
       <button data-queue="${e(t.id)}" data-mode="development">接续看板开发</button></div></details>`:''}
     </div>
     ${t.job?.pr?`<details class="review" data-review="${e(t.id)}" ${focusId===t.id&&location.hash.endsWith('/review')?'open':''}>
      <summary>审阅 PR #${Number(t.job.pr)} · 代码差异与 CI</summary>
      <div class="review-panel" role="status"></div>
      <div class="pmbar"><a href="#inbox/${e(t.id)}/review" class="link">审阅直达链接</a>
      ${/^https?:\/\//.test(data.codeHost||'')?`<a class="link" href="${e(data.codeHost||'')}/${e(project.repo)}/~pulls/${Number(t.job.pr)}" target="_blank" rel="noreferrer">OneDev 审批 · 内网 ↗</a>
      ${t.job.build?`<a class="link" href="${e(data.codeHost||'')}/${e(project.repo)}/~builds/${Number(t.job.build)}/log" target="_blank" rel="noreferrer">构建日志 · 内网 ↗</a>`:''}`:''}</div>
     </details>`:''}
     <button class="link" data-inbox="history" data-thread="${e(t.id)}">${ui("查看完整对话与附件 ↗")}</button>
     ${waiting?`<p>${ui("已保存的验收标准 ·")} ${e(t.note)}</p>`:`<form data-id="${e(t.id)}">
      ${binding(t)}
      <div class="pmbar"><label>${ui("阶段")}<select name="stage">${options(stages,t.stage)}</select></label>
      <label>${ui("优先级")}<select name="priority">${options(priorities,t.priority)}</select></label>
      <label>${ui("里程碑")}<select name="milestone">${options(milestones,t.milestone)}</select></label>
      <label>${ui("负责人")}<input name="owner" maxlength="60" value="${e(t.owner)}"></label></div>
      ${prerequisites(t)}
      <textarea name="note" aria-label="${ui("进展说明")}" rows="2" maxlength="1000" placeholder="${ui("本次进展、阻塞原因或验收依据")}">${e(t.note||'')}</textarea>
      <div class="pmbar"><button class="primary">${ui("保存进展")}</button>${revise?`<button value="accept">${ui("验收通过")}</button>`:''}<output></output></div>
     </form>`}
     <h3>${ui("变更记录")}</h3>${t.history.map(h=>`<div class="event"><small>${date(h.at)} · ${e(ui(h.by))} · ${e(ui(h.stage))} · ${e(ui(h.priority))} · ${e(ui(h.milestone))} · ${e(h.owner||ui("待认领"))}${h.agentRef?' · '+e(h.agentRef):''}</small>${e(h.by==='LoopForge'?h.progress:h.note)}</div>`).join('')||ui("暂无变更")}
    </details>`}).join('')||`<p>${ui("暂无符合条件的需求。")}</p>`
   if(window.uworkLocal)for(const bar of box.querySelectorAll('[data-handover]')){
    const {id,version}=byId.get(bar.dataset.handover)
    const output=bar.querySelector('output')
    bar.querySelector('button').onclick=async()=>{
     try{
      const task=await projectsApi({id,version,action:'exportTask'})
      const a=document.createElement('a')
      a.href=URL.createObjectURL(new Blob([JSON.stringify(task,null,2)],{type:'application/json'}))
      a.download=id+'.json'
      a.click()
      setTimeout(()=>URL.revokeObjectURL(a.href),1000)
     }catch(err){output.textContent=err.message}
    }
    bar.querySelector('input').onchange=async ev=>{
     const file=ev.target.files[0]
     if(!file)return
     try{
      if(file.size>32768)throw Error(ui("回执超过 32 KiB"))
      const receipt=JSON.parse(await file.text())
      await projectsApi({id,version,action:'importReceipt',receipt})
      await loadProjects(id,selector.value)
     }catch(err){output.textContent=err.message;ev.target.value=''}
    }
   }
   for(const review of box.querySelectorAll('[data-review]')){
    review.ontoggle=()=>{if(review.open)openReview(review)}
    if(review.open)review.scrollIntoView({block:'start'})
   }
   for(const btn of box.querySelectorAll('[data-publish]'))btn.onclick=async()=>{
    const t=items.find(i=>i.id===btn.dataset.publish)
    if(!confirm('将发布看板 main '+t.job.release.slice(0,10)+' 的全部前端改动。确认上线？'))return
    btn.disabled=true
    try{
     const r=await fetch('./inbox/publish',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({id:t.id,version:t.version,sha:t.job.release})})
     if(!r.ok)throw Error('发布未确认，请刷新并核对版本')
     location.reload()
    }catch(err){btn.disabled=false;alert(err.message)}
   }
   for(const btn of box.querySelectorAll('[data-queue]'))btn.onclick=async()=>{
    const t=byId.get(btn.dataset.queue)
    const mode=btn.dataset.mode
    const scope=mode==='private'?'执行私有文本任务，读取直接前置自主任务的已验收正文':'修改看板前端并创建 PR，不读前置正文。启用自动交付时，L0、L1 通过检查后将自动合并和发布'
    if(mode&&!confirm('按已保存的需求和验收标准，前置验收且空闲后自动'+scope+'。条件满足时可立即开始并调用模型。确认安排？'))return
    btn.disabled=true
    try{
     await projectsApi({id:t.id,version:t.version,action:mode?'schedule':'unschedule',mode})
     await loadProjects(t.id)
    }catch(err){btn.disabled=false;alert(err.message)}
   }
   for(const btn of box.querySelectorAll('[data-start]'))btn.onclick=async()=>{
    const t=items.find(i=>i.id===btn.dataset.start)
    const action=btn.dataset.mode||'start'
    let feedback
    if(action==='private'&&t.stage==='待验收'){
     feedback=prompt('请填写修改意见。将携带上一稿重新执行和审查。')
     if(!feedback?.trim())return
    }else if(!confirm(itemProject(t)!==defaultProject?`按保存的设计 v${t.projectVersion} 和验收标准开发 ${registry.get(itemProject(t)).repo}，调用模型并创建 PR。由人工审阅和合并，确认发起？`:action==='private'?'按已保存的正文及验收标准拆解、执行和审查，最多自动返工一次。仅处理文本，不读附件、不发布。确认发起？':'将按已保存的需求和验收说明修改 uwork4-console 前端，使用模型并创建 PR。启用自动交付时，L0、L1 通过检查后将自动合并和发布。确认发起？'))return
    btn.disabled=true
    try{
     await projectsApi({id:t.id,version:t.version,action,feedback})
     await loadProjects(t.id)
    }catch(err){btn.disabled=false;alert(err.message)}
   }
   for(const form of box.querySelectorAll('form[data-id]'))form.onsubmit=async ev=>{
    ev.preventDefault()
    const ticket=items.find(t=>t.id===form.dataset.id)
    const {id,version}=ticket
    const button=form.querySelector('button')
    button.disabled=true
    try{
     const dependencies=[...form.querySelectorAll('input[name=depends]:checked')].map(el=>el.value)
     const fields=Object.fromEntries(new FormData(form))
     if(fields.projectKey){
      fields.projectVersion=fields.latest||itemProject(ticket)!==fields.projectKey||!ticket.projectVersion
       ?registry.get(fields.projectKey).version:ticket.projectVersion
      delete fields.latest
     }
     if(ev.submitter?.value==='accept')fields.stage='已验收'
     await projectsApi({id,version,...fields,dependencies})
     if(form.isConnected)await loadProjects(id,selector?.value?fields.projectKey||selector.value:'')
    }catch(err){
     form.querySelector('output').textContent=err.message
     button.disabled=false
    }
   }
  }
  for(const btn of box.querySelectorAll('[data-mile]'))btn.onclick=()=>{$('#mile').value=btn.dataset.mile;draw()}
  for(const field of box.querySelectorAll('#mile,#phase,#keyword'))field.oninput=draw
  draw()
  if(focusId&&focusId!=='open'&&!location.hash.endsWith('/review'))box.querySelector('.request-card[open]')?.scrollIntoView({block:'start'})
 }catch(err){box.textContent=ui("读取失败，请刷新重试。")+err.message}
}

// A selection records geometry only. Screenshots are attached explicitly.
function selectRegion(extra){
 const mask=document.createElement('div')
 mask.className='area-mask'
 mask.tabIndex=0
 mask.innerHTML=`<span>${ui("拖动圈选页面区域 · Esc 取消")}</span><i></i>`
 document.body.append(mask)
 mask.focus()
 mask.onkeydown=e=>{if(e.key==='Escape')mask.remove()}
 mask.onpointercancel=()=>mask.remove()
 mask.onpointerdown=start=>{
  if(!start.isPrimary)return
  mask.setPointerCapture(start.pointerId)
  const rect=e=>[Math.min(start.clientX,e.clientX),Math.min(start.clientY,e.clientY),
   Math.abs(start.clientX-e.clientX),Math.abs(start.clientY-e.clientY)].map(Math.round)
  mask.onpointermove=e=>{
   const [x,y,w,h]=rect(e)
   mask.lastChild.style.cssText='left:'+x+'px;top:'+y+'px;width:'+w+'px;height:'+h+'px'
  }
  mask.onpointerup=e=>{
   mask.remove()
   const [x,y,w,h]=rect(e)
   const selection=ui("页面 ")+extra.page+ui(" · 可视区 ")+innerWidth+'×'+innerHeight+ui(" · 滚动 ")+Math.round(scrollY)+ui(" · 左上 (")+x+', '+y+') · '+w+'×'+h
   ticketDialog('mark',{...extra,selection})
  }
 }
}
async function ticketDialog(mode,extra,id){
 const panel=document.createElement('dialog')
 panel.className='ticket-panel'
 panel.setAttribute('aria-label',ui("需求与反馈"))
 panel.onclose=()=>panel.remove()
 document.body.append(panel)
 panel.innerHTML=`<div class="pmbar"><strong>${ui("需求与反馈")}</strong><button class="link">${ui("关闭")}</button></div><div class="conversation">${ui("正在读取…")}</div>`
 panel.querySelector('button').onclick=()=>panel.close()
 panel.showModal()
 const main=panel.lastChild,e=escapeText
 const api=async(path,body)=>{
  const response=await fetch('./inbox/v1/'+path,body?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:{})
  if(response.status===401)throw Error(ui("请重新登录"))
  const result=await response.json()
  if(!response.ok)throw Error(ui(result.error)||ui("请求未完成"))
  return result
 }
 async function view(threadId){
  const path='me/feedback/'+encodeURIComponent(threadId)
  const detail=threadId?await api(path):null
  if(!detail&&mode==='history'){
   const {items}=await api('me/feedback')
   main.innerHTML=items.map(t=>'<button class="past-ticket" data-open="'+e(t.id)+'">'+e(t.title)+'<small>'+e(t.messagePreview)+'</small></button>').join('')||`<p>${ui("暂无反馈")}</p>`
   for(const btn of main.querySelectorAll('[data-open]'))btn.onclick=()=>view(btn.dataset.open).catch(fail)
   return
  }
  const selection=detail?detail.extra.selection:extra.selection
  main.innerHTML=(selection?'<small>'+e(globalThis.workbenchSelection?.(selection)??selection)+'</small>':'')+(detail?
   '<h3>'+e(detail.title)+'</h3>'+detail.messages.map(m=>'<article><small>'+e(ui(m.author))+' · '+new Date(m.at).toLocaleString(globalThis.workbenchLocale||'zh-CN')+'</small><p>'+e(globalThis.workbenchMessage?.(m)??m.body)+'</p>'+
    (m.attached?`<img loading="lazy" alt="${ui("反馈图片")}" src="./inbox/v1/`+path+'/images/'+Number(m.seq)+'">':'')+'</article>').join(''):'')+
   '<form>'+(detail?'':`<label>${ui("标题")}<input name="title" maxlength="200" required></label>`)+
   '<label>'+(detail?ui("回复"):ui("内容"))+'<textarea name="message" rows="5" maxlength="10000" required></textarea></label>'+
   `<label>${ui("附图（可选，最多 2 MiB）")}<input type="file" accept="image/png,image/jpeg,image/webp" name="picture"></label>`+
   '<button class="primary">'+(detail?ui("发送回复"):mode==='mark'?ui("提交反馈"):ui("提交需求"))+'</button> <output role="status"></output></form>'
  const form=main.querySelector('form')
  let clientMessageId=crypto.randomUUID()
  form.oninput=()=>{clientMessageId=crypto.randomUUID()}
  form.onsubmit=async ev=>{
   ev.preventDefault()
   const button=form.querySelector('button'),status=form.querySelector('output')
   button.disabled=true
   try{
    const fields=new FormData(form),file=fields.get('picture')
    if(file.size>2*1024*1024)throw Error(ui("附图不能超过 2 MiB"))
    const body={clientMessageId,message:fields.get('message')}
    if(file.size)body.image=await new Promise((resolve,reject)=>{
     const reader=new FileReader()
     reader.onload=()=>resolve(reader.result)
     reader.onerror=()=>reject(Error(ui("无法读取图片")))
     reader.readAsDataURL(file)
    })
    if(detail){
     await api(path+'/messages',body)
     await view(threadId)
     panel.scrollTop=panel.scrollHeight
    }else{
     const ticket=await api('feedback',{...body,title:fields.get('title'),kind:mode==='mark'?'feedback':'requirement',context:{extra}})
     panel.close()
     if(page==='inbox')await loadProjects(ticket.id,$('#portfolio')?.value)
     else location.hash='inbox/'+ticket.id
    }
   }catch(err){button.disabled=false;status.textContent=err.message}
  }
 }
 const fail=err=>{main.textContent=err.message}
 await view(id).catch(fail)
}

function agentPicker(agents,t,locked){
 const e=escapeText
 return `<label>${ui("Agent 版本")}<select name="agentRef" ${locked?'disabled':''}>
 <option value="">${ui("未指定")}</option>${agents.map(a=>{
  const ref=a.key+'@'+a.version
  return `<option value="${e(ref)}" ${t.agentRef===ref?'selected':''}>${e(a.name)} · ${e(ref)} · ${e(a.executor)}</option>`
 }).join('')}</select></label>
 <a class="link" href="#agents/${e(t.agentRef||'')}">${t.agentRef?ui("查看定义"):ui("管理 Agent")}</a>`
}

async function loadAgents(root,ref){
 const e=escapeText
 try{
  const agents=await projectsApi({action:'readAgents'})
  if(!root.isConnected)return
  const latest=agents.filter((a,i)=>a.key!==agents[i-1]?.key)
  const id=a=>a.key+'@'+a.version
  const selected=ref==='+'?null:ref?agents.find(a=>id(a)===ref):agents[0]
  if(ref&&ref!=='+'&&!selected)throw Error(ui("未找到这个 Agent 版本，请点击 Agent 管理返回。"))
  const a=selected||{},versions=agents.filter(v=>v.key===a.key),head=versions[0]
  const history=selected&&a!==head
  const before=history?a:versions[1]
  const labels={name:ui("名称"),role:ui("角色职责"),executor:ui("执行器"),model:ui("模型"),prompt:ui("系统提示词"),tools:ui("工具提交"),skills:'Skill',mcp:'MCP'}
  const changes=before?Object.keys(labels).filter(k=>JSON.stringify(before[k])!==JSON.stringify(head[k])):[]
  const field=(k,label,len,required=false,placeholder='')=>`<label>${label}<input name="${k}" maxlength="${len}" value="${e(Array.isArray(a[k])?a[k].join(', '):a[k]||'')}" placeholder="${placeholder}" ${required?'required':''} ${history||k==='key'&&selected?'readonly':''}></label>`
  root.innerHTML=`<aside aria-label="${ui("Agent 清单")}">
  <a href="#agents/+" class="link">${ui("＋ 新建 Agent")}</a>
  ${latest.map(v=>`<a href="#agents/${id(v)}" ${a.key===v.key?'aria-current="true"':''}><b>${e(v.name)}</b><small>${e(v.key)} · v${v.version} · ${e(v.executor)}</small></a>`).join('')}
  </aside><section id="projects">
  <h2>${selected?e(a.name)+' · v'+a.version:ui("新建 Agent")}</h2>
  ${selected?`<small>${new Date(a.at).toLocaleString(globalThis.workbenchLocale||'zh-CN')} · SHA-256 ${a.digest}</small>
  <div class="versions">${versions.map(v=>`<a href="#agents/${id(v)}" ${a===v?'aria-current="true"':''}>v${v.version}${v===head?ui(" 最新"):''}</a>`).join('')}</div>`:''}
  ${before?`<details ${history?'open':''}><summary>v${before.version} → v${head.version} · ${changes.length} ${ui("项变化")}</summary>
  ${changes.map(k=>`<h3>${labels[k]}</h3><div class="compare"><pre>${e(before[k]||'—')}</pre><pre>${e(head[k]||'—')}</pre></div>`).join('')}</details>`:''}
  <form class="project-edit">
  <div class="project-fields">${field('key',ui("编号"),40,true,'reviewer')}${field('name',ui("名称"),60,true,ui("代码审查"))}
  ${field('role',ui("角色职责"),120,true)}${field('executor',ui("执行器别名"),40,true,'review')}
  ${field('model',ui("模型（可选）"),120)}${field('tools',ui("工具仓库 Git 提交号（40 位）"),40)}
  ${field('skills',ui("Skill 目录名"),2700,false,ui("多个用逗号分隔"))}${field('mcp',ui("MCP 目录名"),2700,false,ui("多个用逗号分隔"))}</div>
  <label>${ui("系统提示词")}<textarea rows="7" name="prompt" maxlength="16000" required ${history?'readonly':''}>${e(a.prompt||'')}</textarea></label>
  <p>${window.uworkLocal?ui("定义随任务导出，请勿填写密钥。工具源码由 Git 管理，执行器由本机配置。已绑定的工单会保留原版本。"):ui("请勿填写密钥。工具源码由 Git 管理。")}</p>
  <div class="pmbar"><button class="primary" ${history&&!changes.length?'disabled':''}>${history?ui("恢复此版本为 v")+(head.version+1):selected?ui("保存为 v")+(head.version+1):ui("创建 v1")}</button>
  <output role="status"></output></div></form></section>`
  const form=root.querySelector('form')
  form.onsubmit=async ev=>{
   ev.preventDefault()
   form.querySelector('button').disabled=true
   try{
    const fields=Object.fromEntries(new FormData(form))
    for(const k of ['skills','mcp'])fields[k]=fields[k].split(/[,，\s]+/).filter(Boolean)
    const saved=await projectsApi({...fields,action:'saveAgent',version:head?.version||0})
    if(root.isConnected)location.hash='agents/'+id(saved)
   }catch(err){
    form.querySelector('output').textContent=err.message
    form.querySelector('button').disabled=false
   }
  }
 }catch(err){root.textContent=err.message}
}

async function showObservations(root){
 const e=escapeText
 try{
  let rows
  if(window.uworkLocal){
   const response=await fetch('./observations')
   if(!response.ok)throw Error(ui("读取回执失败"))
   rows=await response.json()
  }else{
   const {items}=await projectsApi()
   const runs=new Map()
   for(const t of items)for(const r of t.runs||[]){
    if(runs.has(r.run))continue
    runs.set(r.run,{id:t.id,project:itemProject(t),workflowRun:r.run,run:r.run,
     reportedAgent:r.profile||'LoopForge',reportedVersion:r.revision||ui("未记录"),
     at:t.history.findLast(h=>h.run===r.run)?.at,stage:t.run===r.run?t.stage:ui("历史运行"),
     tokens:r.tokens,wallMs:r.wallMs,toolCalls:r.toolCalls,sessions:r.sessions||[]})
   }
   rows=[...runs.values()]
  }
  const agent=r=>!window.uworkLocal?r.reportedAgent:r.agentRef||ui("未指定 · ")+r.reportedAgent+' / '+r.reportedVersion
  const picker=(label,fn)=>`<label>${label} <select><option value="">${ui("全部")}</option>${[...new Set(rows.map(fn))].map(s=>'<option>'+e(s)+'</option>').join('')}</select></label>`
  root.innerHTML=`<div class="pmbar">${picker(ui("项目"),r=>r.project)}${picker(ui("Agent 版本"),agent)}
   <button id="refresh">${ui("刷新")}</button><button class="primary">${ui("导出筛选结果")}</button></div>
   <div class="totals"></div><small>${window.uworkLocal?ui("仅统计已收到的交付回执。"):ui("按需求池最近 200 条工单中的运行编号去重。")}${ui("各项总量只计算已报告的值，括号内为覆盖次数。会话按指纹去重。")}</small>
   <div class="reports"></div>`
  const [project,version]=root.querySelectorAll('select')
  root.querySelector('#refresh').onclick=()=>showObservations(root)
  const num=n=>n==null?ui("未知"):n.toLocaleString(globalThis.workbenchLocale)
  function draw(){
   const selected=rows.filter(r=>(!project.value||r.project===project.value)&&(!version.value||agent(r)===version.value))
   const total=key=>{
    const values=selected.map(r=>r[key]).filter(n=>n!=null)
    return (values.length?num(values.reduce((a,b)=>a+b,0)):ui("未知"))+' ('+values.length+'/'+selected.length+')'
   }
   const count=selected.length
   const sessions=new Set(selected.flatMap(r=>r.sessions)).size
   const metrics=[[window.uworkLocal?ui("交付次数"):ui("运行次数"),count],[ui('已验收'),selected.filter(r=>r.stage==='已验收').length],
    [ui("已记录会话"),sessions],['Token',total('tokens')],[ui("耗时 ms"),total('wallMs')],[ui("工具调用"),total('toolCalls')]]
   root.querySelector('.totals').innerHTML=metrics.map(([k,v])=>'<div><small>'+k+'</small><h2>'+v+'</h2></div>').join('')
   root.querySelector('.reports').innerHTML=selected.map(r=>`<details><summary>
    <b>${e(agent(r))}</b> · ${e(r.project)} · ${e(ui(r.stage))} · ${num(r.tokens)} Token
    <small>${r.at?e(new Date(r.at).toLocaleString(globalThis.workbenchLocale)):ui("时间未知")} · ${r.provider?ui("已核对 ")+e(r.provider)+' #'+Number(r.number):window.uworkLocal?ui("手动回执"):ui("工作流记录")}</small></summary>
    <a class="link" href="#inbox/${e(r.id)}">${e(r.id)} ↗</a>
    <p>${ui("回报")} ${e(r.reportedAgent)} / ${e(r.reportedVersion)} ${ui("· 耗时")} ${num(r.wallMs)} ${ui("ms · 工具调用")} ${num(r.toolCalls)}</p>
    <code>${e(r.workflowRun||r.run)} ${ui("· 会话指纹")} ${e(r.sessions.join('、')||ui("未报告"))}</code></details>`).join('')||`<p>${ui("暂无交付回执。导入手动回执或完成命令行派发后，可在这里查看投入和验收结果。")}</p>`
   const download=root.querySelector('.primary')
   download.disabled=!count
   download.onclick=()=>{
    const a=document.createElement('a')
    a.href=URL.createObjectURL(new Blob([JSON.stringify({schema:'uwork4.observations.v1',runs:selected},null,2)],{type:'application/json'}))
    a.download='uwork4-observations.json'
    a.click()
    setTimeout(()=>URL.revokeObjectURL(a.href),1000)
   }
  }
  project.onchange=version.onchange=draw
  draw()
 }catch(err){root.textContent=err.message}
}
