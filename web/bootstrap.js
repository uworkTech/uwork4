async function showBootstrap(root) {
  const t = (zh, en) => globalThis.workbenchLocale === 'en' ? en : zh
  const e = escapeText
  root.innerHTML = heading(t('项目接入', 'Project setup')) + '<p>…</p>'
  try {
    const response = await fetch('/bootstrap')
    if (!response.ok) throw Error()
    const { projects, gitea, forgeUrl, unavailable } = await response.json()
    if (location.hash !== '#setup') return
    const command = 'uwork4 inspect --markdown\nuwork4 init --json\nuwork4 doctor'
    const cards = projects.map(item => `
      <article class="boot-card">
        <div class="boot-row">
          <h3>${e(item.key)}</h3>
          <span class="boot-tag" data-ready="${item.ready}">${item.ready ? t('已接入','Connected') : t('需检查','Check order')}</span>
        </div>
        <p><code>${e(item.head.slice(0,12))}</code> · ${e(item.agent || t('手动交接','Manual handoff'))} · ${e(ui(item.stage || ''))}</p>
        <div class="boot-links">
          <a href="#inbox/${e(item.ticket)}">${t('查看首单','First order')} →</a>
          <a data-graph="${e(item.key)}" href="#arch/now">${t('核对架构','Review architecture')} ↗</a>
          <a data-graph="${e(item.key)}" href="#arch/deploy">${t('部署草稿','Deployment draft')} ↗</a>
        </div>
        <details><summary>${t('知识草稿','Knowledge draft')}</summary>
          <pre>${e(item.draft)}</pre>
          <button data-note="${e(item.key)}">${t('下载 Markdown','Download Markdown')} ↓</button>
        </details>
      </article>`).join('')
    root.innerHTML = heading(t('项目接入','Project setup')) + `
      <div class="boot-layout">
        <section>
          <div class="boot-row"><h2>${(selfHosted?t('接入记录','Onboarding records'):t('已登记的仓库','Registered repositories'))} · ${projects.length}</h2>
          <button id="boot-refresh">${t('刷新','Refresh')} ↻</button></div>
          ${selfHosted&&!cards?'<p>'+t('进入项目与需求创建项目，或从已有 Gitea 仓库复制路径。','Create a project in Projects or copy an existing repository path.')+'</p>':cards || '<p>'+t('暂无接入记录。先在终端预览仓库，再登记首单。','Preview your checkout in a terminal, then register your first order.')+'</p>'}
          <p>${t('已接入表示首单已建，不代表已运行模型或验收通过。','Connected means an order exists, not that an agent ran or the work was accepted.')}</p>
        </section>
        <aside class="boot-guide">
          <small>BOOTSTRAP / 1.3</small>
          <h2>${t('接入一个 Git 项目','Connect a Git project')}</h2>
          <p>${t('在 uwork4 源码目录运行 ./start.command install。然后进入要接入的项目，在终端逐行执行：','Run ./start.command install in the uwork4 source folder. In the target checkout, run each line below:')}</p>
          <pre>${command}</pre>
          <button id="boot-copy">${t('复制命令','Copy commands')}</button>
          <p>${t('第一步只读预览。确认草稿后再运行 init，它会在本机创建项目、架构草稿和首单，不修改代码仓库。','Inspect is read-only. After review, init creates the local project, graph draft and first order without changing your repository.')}</p>
          <p>${t('最后运行诊断并刷新本页。密钥只在本机配置。','Run diagnostics and refresh this page. Keep secrets in local configuration.')}</p>
        </aside>
      </div>`
    if(selfHosted){
      const aside=root.querySelector('.boot-guide')
      aside.innerHTML='<small>SELF-HOSTED / 1.3</small><h2>'+t('登记项目','Register a project')+'</h2>'+
       '<p>'+t('在项目与需求中创建项目，填写对应的组织名/仓库名。这里只列出代码仓库，不自动授权或派发。','Create a project in Projects using its owner/repository. Listing repositories does not grant execution rights.')+'</p>'+
       (forgeUrl?'<p><a target="_blank" rel="noreferrer" href="'+e(forgeUrl)+'">Gitea ↗</a></p>':'')+
       (unavailable?'<p>'+t('仓库目录暂不可用','Repository catalog unavailable')+'</p>':'')+
       '<p><a href="#connections">'+t('设置模型与 LoopForge','Configure model and LoopForge')+'</a></p>'
    }
    mountGitea(root.querySelector('.boot-layout section'),gitea)
    root.querySelector('#boot-refresh').onclick = () => showBootstrap(root)
    if(!selfHosted)root.querySelector('#boot-copy').onclick = async event => {
      const button = event.currentTarget
      try {
        await navigator.clipboard.writeText(command)
        button.textContent = t('已复制','Copied')
      } catch {
        window.getSelection().selectAllChildren(root.querySelector('.boot-guide pre'))
        button.textContent = t('请手动复制','Copy manually')
      }
    }
    for (const link of root.querySelectorAll('[data-graph]')) link.onclick = () => { topologyProject = link.dataset.graph }
    for (const button of root.querySelectorAll('[data-note]')) button.onclick = () => {
      const item = projects.find(row => row.key === button.dataset.note)
      const link = document.createElement('a')
      link.href = URL.createObjectURL(new Blob([item.draft], {type:'text/markdown;charset=utf-8'}))
      link.download = item.key + '-draft.md'
      link.click()
      setTimeout(() => URL.revokeObjectURL(link.href), 1000)
    }
  } catch {
    if (location.hash === '#setup') root.textContent = t('无法读取接入状态，请刷新后重试。','Could not load setup status. Refresh to retry.')
  }
}
