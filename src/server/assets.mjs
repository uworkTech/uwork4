import { readFileSync } from 'node:fs'

// Only these assets are served. Classic scripts share a scope and boot in this order.
const files = {
  '/': ['text/html', ['index.html']],
  '/style.css': ['text/css', ['style.css', 'deploy.css', 'inbox.css', 'knowledge.css', 'bootstrap.css']],
  '/local.js': ['text/javascript', ['language.js', 'deploy.js', 'inbox.js', 'knowledge.js', 'gitea.js', 'bootstrap.js', 'connections.js', 'app.js']]
}

function read(name) {
  return readFileSync(new URL('../../web/' + name, import.meta.url), 'utf8')
}

export function browserAssets() {
  const assets = new Map()
  for (const [route, [type, names]] of Object.entries(files)) {
    assets.set(route, { type, body: names.map(read).join('\n') })
  }
  return assets
}
