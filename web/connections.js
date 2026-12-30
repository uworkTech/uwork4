async function showConnections(view){
 const t=(zh,en)=>globalThis.workbenchLocale==='en'?en:zh
 const field=(key,label,type='text',hint='',required=true)=>`<label>${label}
  <input name="${key}" type="${type}" placeholder="${hint}" ${required?'required':''} autocomplete="${type==='password'?'new-password':'off'}"></label>`
 const submit=(label,remove)=>`<div class="boot-links"><button type="submit">${label}</button>
  <button type="button" class="forget" data-forget="${remove}">${t('移除','Remove')}</button></div><output role="status"></output>`
 const keep=t('已保存，留空保留','Saved · leave blank to keep')
 const connectionError=t('请检查连接地址、凭据和服务配置。','Check the endpoint, credentials and service configuration.')
 view.innerHTML=heading(t('服务设置','Connections'))+`<section class="connections">
 <div>
  <form class="boot-card" data-config="model">
   <small>01 / CHAT COMPLETIONS</small><h2>${t('模型直连','Direct model')}</h2>
   <p>${t('可选。仅发送下方手动提交的文字，不读取仓库或工单。','Optional. Only submitted text is sent. No tickets or repository files are read.')}</p>
   ${field('baseURL','Base URL','url','https://api.example.org/v1')}
   ${field('model',t('模型名','Model'))}
   ${field('apiKey','API Key','password')}
   ${submit(t('保存模型','Save model'),'model')}
  </form>
  <form class="boot-card" data-config="draft">
   <h2>${t('起草需求','Draft a requirement')}</h2>
   <textarea name="brief" rows="3" required maxlength="5000" aria-label="Brief" placeholder="${t('用一段话描述想解决的问题','Describe the problem you want to solve')}"></textarea>
   <button>${t('发送给已保存的模型','Send to saved model')}</button>
   <output role="status"></output>
  </form>
 </div>
 <div>
  <form class="boot-card" data-config="loopforge">
   <small>02 / LOOPFORGE</small><h2>${t('开发工作流','Development workflow')}</h2>
   <p>${t('沿用 LoopForge 的模型和密钥。保存时只验证绑定，不创建运行。实际派发需在主机配置项目。','Uses LoopForge’s own model and credentials. Saving verifies the binding without starting a run. Configure project dispatch on the host.')}</p>
   ${field('origin',t('服务根地址','Service origin'),'url','https://forge.example.org')}
   ${field('name',t('登录名','Username'))}
   ${field('password',t('密码','Password'),'password')}
   ${field('projectId',t('项目 ID','Project ID'))}
   ${field('workflowId',t('工作流 ID','Workflow ID'))}
   ${field('sandboxProfileId',t('沙箱配置 ID','Sandbox profile ID'))}
   ${submit(t('验证并保存','Verify and save'),'loopforge')}
  </form>
  <form method="post" action="/logout"><button>${t('退出登录','Sign out')}</button></form>
 </div></section>`
 const root=view.querySelector('.connections')
 async function call(data){
  const res=await fetch('/connections',data?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)}:{})
  if(!res.ok)throw Error()
  return res.json()
 }
 function fill(form,config){
  const values=config[form.dataset.config]
  for(const input of form.querySelectorAll('input')){
   if(input.type==='password'){
    input.value=''
    input.required=!values
    input.placeholder=values?keep:''
   }else input.value=values?.[input.name]||''
  }
  form.querySelector('.forget').hidden=!values
 }
 const forms=root.querySelectorAll('form[data-config]')
 for(const form of forms)form.onsubmit=event=>event.preventDefault()
 try{
  const status=await call()
  for(const form of forms){
   const kind=form.dataset.config,output=form.querySelector('output')
   const send=async remove=>{
    if(remove&&!confirm(t('移除此连接及凭据？','Remove this connection and its credentials?')))return
    const input=remove?{action:'remove-'+kind}:{...Object.fromEntries(new FormData(form)),action:kind}
    for(const button of form.querySelectorAll('button'))button.disabled=true
    output.textContent='…'
    try{
     const result=await call(input)
     if(kind==='draft')output.textContent=result.draft
     else{
      fill(form,result)
      output.textContent=remove?t('已移除','Removed'):t('已保存','Saved')
     }
    }catch{output.textContent=connectionError}
    finally{for(const button of form.querySelectorAll('button'))button.disabled=false}
   }
   if(kind!=='draft'){
    fill(form,status)
    form.querySelector('.forget').onclick=()=>send(true)
   }
   form.onsubmit=event=>{event.preventDefault();send(false)}
  }
 }catch{root.textContent=connectionError}
}
