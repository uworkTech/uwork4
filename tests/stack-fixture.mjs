import {createHash} from 'node:crypto'
const workflow={id:'review',projectId:'demo',sandboxProfileId:'dev'}
let input='',started=false
const server=Bun.serve({hostname:'127.0.0.1',port:12999,async fetch(req){
 const path=new URL(req.url).pathname
 if(path==='/v1/chat/completions'&&req.headers.has('authorization')){
  const body=await req.json()
  return Response.json({choices:[{message:{content:'Preview: '+body.messages.at(-1).content}}]})
 }
 if(path==='/api/auth/password')return new Response('',{headers:{'Set-Cookie':'session=test; Path=/'}})
 if(req.headers.get('cookie')!=='session=test')return new Response('',{status:403})
 if(path==='/api/workflows')return Response.json([workflow])
 if(path==='/api/runs'&&req.method==='POST'&&!started){
  input=(await req.json()).input
  started=true
  return Response.json({id:'run-10'})
 }
 const result=JSON.stringify({schema:'uwork4.result.v1',ref:JSON.parse(input).ref,head:process.env.TEST_SHA,
  number:1,agent:'demo',agentVersion:'v1',summary:'Test delivery'})
 if(path==='/api/runs/run-10')return Response.json({id:'run-10',workflowId:'review',workflowSnapshot:workflow,input,
  status:'succeeded',usage:{totalTokens:203},timing:{wallMs:500},nodes:{verify:{status:'succeeded',attempt:1,toolCalls:0}},
  artifacts:[{id:'artifact-1',name:'delivery',runId:'run-10',nodeId:'verify',attempt:1,size:Buffer.byteLength(result),
   sha256:createHash('sha256').update(result).digest('hex')}]})
 if(path.endsWith('/artifacts/artifact-1'))return new Response(result)
 return new Response('',{status:404})
}})
setTimeout(()=>server.stop(true),180000)
