// Run from a checkout of the proposed change. Pass its review number as the only argument.
// This example reads HEAD and emits an existing delivery. It makes no commits or network requests.
import {execFileSync} from 'node:child_process'
import {readFileSync} from 'node:fs'

const task=JSON.parse(readFileSync(0,'utf8'))
const number=Number(process.argv[2])
if(task.schema!=='uwork4.task.v1'||!Number.isSafeInteger(number)||number<1)throw Error('检查任务和请求编号')
const head=execFileSync('git',['rev-parse','--verify','HEAD'],{encoding:'utf8'}).trim()
process.stdout.write(JSON.stringify({
 schema:'uwork4.result.v1',ref:task.ref,agentDigest:task.agent?.digest,agent:'review-head',agentVersion:'1',
 number,head,summary:'已关联已有提交，请按工单验收。'
})+'\n')
