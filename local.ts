import { startWorkbench } from './src/server/workbench'

export { localServer } from './src/server/workbench'
export { startWorkbench }

if (import.meta.main) {
  const { url } = startWorkbench()
  console.log('uwork4', String(url))
}
