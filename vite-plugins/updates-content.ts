import { existsSync, readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { env } from 'node:process'
import type { Plugin } from 'vite'

import { parseChangelog } from '../src/domain/updates/changelog.ts'
import { loadPostsFromFiles } from '../src/domain/updates/posts.ts'
import type { UpdatesContent } from '../src/domain/updates/types.ts'

const MODULE_ID = 'virtual:updates-content'
const RESOLVED_ID = `\0${MODULE_ID}`

function resolvePaths(rootDir: string, postsDir?: string) {
  return {
    changelog: path.resolve(rootDir, 'CHANGELOG.md'),
    posts: path.resolve(postsDir ?? (env['UPDATES_POSTS_DIR'] || path.join(rootDir, 'content', 'posts'))),
  }
}

export function loadUpdatesContentFromDisk(
  rootDir: string,
  options: { includeDrafts: boolean; postsDir?: string },
): UpdatesContent {
  const paths = resolvePaths(rootDir, options.postsDir)
  const names = existsSync(paths.posts) ? readdirSync(paths.posts).filter((name) => name.endsWith('.md')) : []
  const files = names.sort().map((name) => {
    const filePath = path.join(paths.posts, name)

    return { filePath, raw: readFileSync(filePath, 'utf8') }
  })

  return {
    changelog: parseChangelog(readFileSync(paths.changelog, 'utf8'), paths.changelog),
    posts: loadPostsFromFiles(files, options),
  }
}

export function updatesContentPlugin(): Plugin {
  let rootDir = ''
  let isServe = false

  return {
    name: 'updates-content',
    configResolved(config) {
      rootDir = config.root
      isServe = config.command === 'serve'
    },
    resolveId(id) {
      return id === MODULE_ID ? RESOLVED_ID : undefined
    },
    load(id) {
      if (id !== RESOLVED_ID) return undefined

      const data = loadUpdatesContentFromDisk(rootDir, { includeDrafts: isServe })

      return `export const updatesContent = ${JSON.stringify(data)};`
    },
    configureServer(server) {
      const paths = resolvePaths(rootDir)
      const reload = (file: string) => {
        const changed = path.resolve(file)
        const isPost = path.dirname(changed) === paths.posts && changed.endsWith('.md')
        if (changed !== paths.changelog && !isPost) return

        const module = server.moduleGraph.getModuleById(RESOLVED_ID)
        if (module) server.moduleGraph.invalidateModule(module)
        server.ws.send({ type: 'full-reload' })
      }

      server.watcher.add([paths.changelog, paths.posts])
      server.watcher.on('add', reload).on('change', reload).on('unlink', reload)
    },
  }
}
