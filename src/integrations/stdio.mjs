import {execFileSync} from 'node:child_process'
import {isAbsolute} from 'node:path'

// A local operator selects an absolute executable and fixed arguments. Task text travels only via stdin.
export function stdioExecutor(config){
 const {command,args=[],cwd,timeoutMs=300000}=config||{}
 if(typeof command!=='string'||!isAbsolute(command)||!Array.isArray(args)||!args.every(a=>typeof a==='string')||
    typeof cwd!=='string'||!isAbsolute(cwd)||!Number.isSafeInteger(timeoutMs)||timeoutMs<1||timeoutMs>3600000)
  throw Error('执行器配置无效')
 return task=>{
  let output
  try{
   output=execFileSync(command,args,{cwd,input:JSON.stringify(task)+'\n',timeout:timeoutMs,
    killSignal:'SIGKILL',maxBuffer:32768,encoding:'utf8',stdio:['pipe','pipe','ignore'],
    env:{PATH:process.env.PATH,HOME:process.env.HOME,LANG:process.env.LANG,TMPDIR:process.env.TMPDIR}})
  }catch{throw Error('执行器失败、超时或输出超过 32 KiB，请核对外部运行')}
  if(Buffer.byteLength(output)>32768)throw Error('执行器输出超过 32 KiB')
  try{return JSON.parse(output)}catch{throw Error('执行器未返回单个 JSON 对象')}
 }
}
