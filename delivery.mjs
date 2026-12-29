function assess(changes,sameHead=true){
 const files=changes.length
 const lines=changes.reduce((n,c)=>n+c.added+c.removed,0)
 const changed=changes.flatMap(c=>c.diff?.split('\n').filter(l=>/^[+-]/.test(l))||[])
 // Match operations on both sides of the diff. Displaying an existing release is read-only.
 const rules=[
  [/auth|password|credential|secret|token|session|cookie|permission|privilege|登录|凭据|授权|权限|数据库|密钥/i,'登录、权限或敏感数据可能受影响'],
  [/\/operator|\/publish|\b(?:approve|merge|publish|deploy|dispatch)\b|data-(?:publish|start)|部署|发布(?!版本)|合并|审批|发起开发|删除|支付|费用|预算/i,'涉及发布、审批、任务操作或费用'],
  [/\b(?:fetch|XMLHttpRequest|WebSocket|EventSource|sendBeacon|postMessage|localStorage|indexedDB|openDatabase|projectsApi|import|require|Worker)\b|https?:|@import|url\s*\(|\.submit\s*\(|\b(?:POST|DELETE|PUT|PATCH)\b/i,'涉及网络、存储或数据写入'],
  [/\b(?:eval|outerHTML|insertAdjacentHTML|srcdoc|location|document\.write)\b|<\/?(?:script|iframe|form|object|embed|base)\b|\bon\w+\s*=|javascript:|\b(?:href|src|action)\s*=|\bescapeText\s*=|\$\{\s*(?:t|item|data)\.[\w.]+\s*\}/i,'涉及动态内容、跳转或交互行为'],
  [/\bFunction\s*\(/,'涉及动态脚本执行']
 ]
 // Retain the HTML sink check unless the only edit is the same list renderer's arrow body.
 const htmlChange=changes.some(c=>{
  const html=c.diff?.split('\n').filter(l=>/^[+-].*innerHTML/i.test(l))||[]
  if(!html.length)return false
  const [before,after]=html
  return html.length!==2||!before.startsWith('-')||!after.startsWith('+')||
   !before.endsWith('=>`')||!after.endsWith('=>{')||before.slice(1,-1)!==after.slice(1,-1)
 })
 const sensitive=rules.find(([re])=>changed.some(l=>re.test(l)))?.[1]||
  (htmlChange?'涉及动态 HTML 渲染':'')
 let level,reason
 if(!sameHead||!files||!lines||changes.some(c=>!c.diff)||changed.length!==lines){
  level='L4';reason='提交已变化或差异不完整，需重新审查'
 }else if(changes.some(c=>!['app.js','inbox.js','deploy.js','style.css','inbox.css','deploy.css','page.html'].includes(c.file))||sensitive){
  level='L4';reason=sensitive||'超出看板前端范围'
 }else if(lines>300||files>5){
  level='L3';reason='变更较大，先核对设计与影响范围'
 }else if(lines>100||files>3){
  level='L2';reason='常规前端功能调整'
 }else if(lines<=20&&changes.every(c=>c.file.endsWith('.css'))){
  level='L0';reason='仅少量样式变更'
 }else{
  level='L1';reason='小范围前端变更'
 }
 return {level,reason,files,lines}
}
function decide(review){
 const {status,sha,head,ci,preview,base,verified,reviews,risk,checkError}=review
 if(status!=='OPEN'||!ci||ci.status!=='SUCCESSFUL')return {mode:'wait',reason:'等待当前版本 CI 通过'}
 if(!verified||checkError||!sha||sha!==head||!preview||preview.headCommitHash!==sha||
    !base||preview.targetHeadCommitHash!==base||!ci.sha||preview.mergeCommitHash!==ci.sha)
  return {mode:'hold',reason:'提交、主分支、独立审查或预合并版本需要重新核对'}
 if(!Array.isArray(reviews)||reviews.some(r=>!['APPROVED','EXCLUDED'].includes(r.status)))
  return {mode:'hold',reason:'OneDev 仍有审阅意见或指定审阅人待处理'}
 if(!['L0','L1','L2'].includes(risk.level))return {mode:'human',reason:risk.reason}
 return {mode:'auto',reason:'独立审查、回归和预合并 CI 均通过'}
}
function summary(review){
 const {level,files,lines,reason}=review.risk
 const ci=review.ci
 const decision=decide(review)
 const clean=s=>String(s||'').replace(/[\r\n\t]+/g,' ').slice(0,100)
 return ['看板 PR #'+review.pr+' · '+clean(review.title),
  review.purpose?'内容与影响 · '+clean(review.purpose):'',
  level+' · '+files+' 个文件 · 增删 '+lines+' 行 · '+reason,
  '提交 '+review.sha.slice(0,10)+' · '+(ci?'CI #'+ci.number+' '+ci.status:'等待 CI'),
  '影响文件 · '+review.changes.map(c=>c.file+' +'+c.added+' −'+c.removed).join('，').slice(0,135),
  review.status!=='OPEN'?'当前状态 '+review.status:
   decision.mode==='auto'?'自动审查通过 · '+decision.reason+'，待合并，尚未发布':
   decision.mode==='human'?'请你审阅 · 建议先确认上述影响范围。可回复「通过看板 PR '+review.pr+' '+review.sha.slice(0,10)+'」或说明修改意见':
   decision.reason
 ].filter(Boolean).join('\n')
}
const verification={onFailure:'reject',rejectTo:'developer',maxReworks:1}

export {assess,decide,summary,verification}
