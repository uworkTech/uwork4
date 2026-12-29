import { expect, test } from 'bun:test'
import { readdirSync } from 'node:fs'
import { join, relative } from 'node:path'
import { Script } from 'node:vm'
import { browserAssets } from '../src/server/assets.mjs'

const root = join(import.meta.dir, '..')

test('the repository root contains only the two executable source entry points', () => {
  const sources = readdirSync(root).filter(name => /\.(?:[cm]?[jt]s|py|css|html)$/.test(name))
  expect(sources.sort()).toEqual(['dispatch.ts', 'local.ts'])
})

test('the HTTP server does not include CLI dispatch or external executors', async () => {
  const inputs = new Set<string>()
  const result = await Bun.build({
    entrypoints: [join(root, 'local.ts')],
    target: 'bun',
    write: false,
    plugins: [{
      name: 'inspect-server-imports',
      setup(build) {
        build.onLoad({filter: /./}, ({path}) => {
          inputs.add(relative(root, path))
        })
      }
    }]
  })
  expect(result.success).toBe(true)
  expect(inputs.has('src/board/index.ts')).toBe(true)
  expect([...inputs].filter(path => /^(dispatch\.ts$|src\/(dispatch|integrations)\/)/.test(path))).toEqual([])
})

test('the browser gets only the documented assets, in executable order', () => {
  const assets = browserAssets()
  expect([...assets.keys()].sort()).toEqual(['/', '/local.js', '/style.css'])
  const html = assets.get('/').body
  expect(html).toContain('src="/local.js"')
  expect(html).toContain('href="/style.css"')
  const js = assets.get('/local.js').body
  expect(js.indexOf('function workbenchLanguage')).toBeGreaterThanOrEqual(0)
  expect(js.indexOf('function loadProjects')).toBeGreaterThan(js.indexOf('function workbenchLanguage'))
  expect(() => new Script(js)).not.toThrow()
})
