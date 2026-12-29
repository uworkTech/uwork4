import { startWorkbench } from './src/server/workbench'
import { dataDirectory } from './src/config/settings.mjs'
import { guardWorkspace } from './src/config/activity'

export { localServer } from './src/server/workbench'
export { startWorkbench }

if (import.meta.main) {
  if ((process.env.UWORK_MODE ?? 'local') === 'local' && !process.env.INBOX_TOKEN) guardWorkspace(dataDirectory())
  const { url } = startWorkbench()
  console.log('uwork4', String(url))
}
