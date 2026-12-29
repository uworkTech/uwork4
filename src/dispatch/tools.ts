import {execFileSync} from 'node:child_process'
import {isAbsolute} from 'node:path'

// Inspect objects at the pinned commit, without checking out or running tool code.
export function checkTools(agent,dir){
 if(!agent?.tools)return
 if(typeof dir!=='string'||!isAbsolute(dir))throw Error('请配置工具仓库 toolsDir 绝对路径')
 const git=(...args)=>{
  try{
   return execFileSync('git',['--no-replace-objects','-C',dir,...args],{
    encoding:'utf8',timeout:10000,stdio:['ignore','pipe','ignore'],
    env:{PATH:process.env.PATH,HOME:process.env.HOME,GIT_NO_LAZY_FETCH:'1',GIT_CEILING_DIRECTORIES:dir}
   }).trimEnd()
  }catch{throw Error('工具仓库或提交不可用')}
 }
 if(git('rev-parse','--show-prefix')||git('cat-file','-t',agent.tools)!=='commit')throw Error('请检查工具仓库根目录和提交')
 const paths=[...agent.skills.map(k=>'skills/'+k+'/SKILL.md'),...agent.mcp.map(k=>'mcp/'+k)]
 if(!paths.length)return
 const files=new Map(git('ls-tree',agent.tools,'--',...paths).split('\n').map(line=>{
  const [info,path]=line.split('\t')
  return [path,info.split(' ')[0]]
 }))
 for(const path of paths){
  const mode=files.get(path)
  if(path.startsWith('mcp/')?mode!=='040000':!['100644','100755'].includes(mode))throw Error('工具提交中缺少 '+path)
 }
}
