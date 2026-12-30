import {createHash} from 'node:crypto'

function text(value,limit){
 if(typeof value!=='string'||!value.trim()||value.length>limit||value.includes('\0'))throw Error('回执字段缺失或过长')
 return value.trim()
}
function counter(value){
 if(value==null)return null
 if(!Number.isSafeInteger(value)||value<0)throw Error('用量需要非负整数')
 return value
}
const fingerprint=value=>createHash('sha256').update(value).digest('hex')

// Import only explicit fields. A receipt is a self-report, never permission to merge or run code.
export function handover({input,agent,ticket,state,design,blocked,writeEvent,verified}){
 if(ticket?.kind!=='requirement'||!design||state.version!==input.version||
    !['已排期','开发中'].includes(state.stage)||blocked||!state.note.trim()||state.job)
  throw Error('先保存排期和验收标准，核对设计版本并确保前置需求已验收')
 const task={schema:'uwork4.task.v1',id:ticket.id,version:state.version,design,
  title:ticket.title,description:ticket.message,acceptance:state.note,...(agent?{agent}:{})}
 const ref=fingerprint(JSON.stringify(task))
 if(input.action==='exportTask')return {...task,ref}
 const r=input.receipt
 if(r?.schema!=='uwork4.receipt.v1'||r.ref!==ref)throw Error('回执不属于当前任务版本')
 if(agent&&r.agentDigest!==agent.digest)throw Error('回执未确认指定的 Agent 定义指纹')
 const profile=text(r.agent,100),revision=text(r.agentVersion,100),summary=text(r.summary,1500)
 const url=new URL(text(r.delivery,500))
 const bundled=verified?.provider==='gitea'&&url.protocol==='http:'&&url.hostname==='localhost'&&url.port
 if((url.protocol!=='https:'&&!bundled&&!(verified?.provider==='onedev'&&url.protocol==='http:'))||url.password||url.username||url.search||url.hash)
  throw Error('交付地址需为不含账号、查询参数或片段的 HTTPS 链接')
 if(verified&&verified.delivery!==url.href)throw Error('交付地址与核对结果不一致')
 const run='local-'+ref
 const usage={run,profile,revision,tokens:counter(r.tokens),wallMs:counter(r.wallMs),toolCalls:counter(r.toolCalls),
  sessions:verified?.sessions??(r.session?[fingerprint(text(r.session,500)).slice(0,20)]:[]),
  ...(verified?.workflowRun?{workflowRun:verified.workflowRun}:{}),
  ...(verified?.workflowUsage?{roles:verified.workflowUsage.roles,reworks:verified.workflowUsage.reworks,
   usd:verified.workflowUsage.usd}:{}),
  ...(verified?{review:{provider:verified.provider,number:verified.number,head:verified.head,checkedAt:verified.checkedAt,
   ...(verified.oneDev?{oneDev:verified.oneDev}:{})}}:{}),
  ...(agent?{agentRef:state.agentRef,agentDigest:agent.digest,executor:agent.executor}:{}),
  delivery:url.href,summary,designVersion:design.version,tools:agent?.tools||design.tools}
 const next={...state,run,usage,at:new Date().toISOString(),stage:'待验收',by:verified?'Git 回读':'导入回执',version:state.version+1}
 writeEvent(ticket.id,next,(verified?'已核对远端提交 '+verified.head+' · ':'外部交付待核验 · ')+profile+' @ '+revision+'\n'+summary+'\n'+url.href)
 return {id:ticket.id,stage:next.stage,version:next.version}
}
