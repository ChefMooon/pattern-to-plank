import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { build, createServer } from 'vite'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { loadUpdatesContentFromDisk, updatesContentPlugin } from './updates-content.ts'

const repoRoot = path.resolve(import.meta.dirname, '..')
const tempDirs: string[] = []

afterEach(() => {
  vi.unstubAllEnvs()
  for (const dir of tempDirs.splice(0)) rmSync(dir, { recursive: true, force: true })
})

function post(title: string, extra = '', body = 'Body text.') {
  return `---\ntitle: ${title}\ndate: 2026-12-25\nsummary: A summary.\n${extra}---\n\n${body}\n`
}

function makeRoot(posts: Record<string, string> = {}) {
  const root = mkdtempSync(path.join(tmpdir(), 'updates-content-'))
  tempDirs.push(root)
  writeFileSync(path.join(root, 'CHANGELOG.md'), '# Changelog\n\n## [Unreleased]\n\n### Added\n\n- A thing.\n')

  const postsDir = path.join(root, 'content', 'posts')
  mkdirSync(postsDir, { recursive: true })
  writeFileSync(path.join(postsDir, '.gitkeep'), '')
  for (const [name, raw] of Object.entries(posts)) writeFileSync(path.join(postsDir, name), raw)

  return root
}

const draftAndPublished = {
  'published.md': post('Published'),
  'secret-draft.md': post('Hidden', 'draft: true\n', 'UNPUBLISHED-MARKER'),
}

async function buildOutput(root: string) {
  const entry = path.join(root, 'entry.js')
  writeFileSync(entry, "import { updatesContent } from 'virtual:updates-content'\nconsole.log(updatesContent)\n")

  const result = await build({
    root,
    configFile: false,
    logLevel: 'silent',
    plugins: [updatesContentPlugin()],
    build: { write: false, minify: false, rollupOptions: { input: entry } },
  })

  return (Array.isArray(result) ? result : [result])
    .flatMap((item) => ('output' in item ? item.output : []))
    .map((chunk) => (chunk.type === 'chunk' ? chunk.code : ''))
    .join('\n')
}

describe('loadUpdatesContentFromDisk', () => {
  it('reads the changelog and the Markdown posts, ignoring other files', () => {
    const root = makeRoot({ 'first-post.md': post('First'), 'notes.txt': 'not a post' })

    const content = loadUpdatesContentFromDisk(root, { includeDrafts: false })

    expect(content.changelog.map((release) => release.version)).toEqual(['Unreleased'])
    expect(content.posts.map((item) => item.slug)).toEqual(['first-post'])
  })

  it('treats a missing posts directory as no posts', () => {
    const root = makeRoot()
    rmSync(path.join(root, 'content'), { recursive: true })

    expect(loadUpdatesContentFromDisk(root, { includeDrafts: true }).posts).toEqual([])
  })

  it('reads posts from UPDATES_POSTS_DIR unless a directory is passed', () => {
    const root = makeRoot({ 'from-root.md': post('Root') })
    const other = path.join(makeRoot({ 'from-env.md': post('Env') }), 'content', 'posts')
    vi.stubEnv('UPDATES_POSTS_DIR', other)

    const slugs = (postsDir?: string) =>
      loadUpdatesContentFromDisk(root, { includeDrafts: false, postsDir }).posts.map((item) => item.slug)

    expect(slugs()).toEqual(['from-env'])
    expect(slugs(path.join(root, 'content', 'posts'))).toEqual(['from-root'])
  })

  it('treats an empty UPDATES_POSTS_DIR as unset', () => {
    const root = makeRoot({ 'from-root.md': post('Root') })
    vi.stubEnv('UPDATES_POSTS_DIR', '')

    const content = loadUpdatesContentFromDisk(root, { includeDrafts: false })

    expect(content.posts.map((item) => item.slug)).toEqual(['from-root'])
  })

  it('keeps drafts only when asked to', () => {
    const root = makeRoot(draftAndPublished)
    const slugs = (includeDrafts: boolean) =>
      loadUpdatesContentFromDisk(root, { includeDrafts }).posts.map((item) => item.slug)

    expect(slugs(false)).toEqual(['published'])
    expect(slugs(true)).toEqual(['published', 'secret-draft'])
  })

  it.each([
    ['a missing title', { 'bad.md': post('') }, /bad\.md: missing title/],
    ['a bad date', { 'bad.md': post('Bad').replace('2026-12-25', '2026-02-30') }, /bad\.md: invalid date/],
    [
      'a duplicate slug',
      { 'one.md': post('One'), 'two.md': post('Two', 'slug: one\n') },
      /Duplicate slug "one" in .*one\.md and .*two\.md/,
    ],
  ])('names the file for %s', (_case, posts, message) => {
    const root = makeRoot(posts)

    expect(() => loadUpdatesContentFromDisk(root, { includeDrafts: false })).toThrow(message)
  })

  it('accepts the content in this repository', () => {
    const content = loadUpdatesContentFromDisk(repoRoot, { includeDrafts: true })

    expect(content.changelog.length).toBeGreaterThan(0)
  })
})

describe('updatesContentPlugin', () => {
  it('leaves draft posts out of a production build', async () => {
    const output = await buildOutput(makeRoot(draftAndPublished))

    expect(output).toContain('published')
    expect(output).not.toContain('secret-draft')
    expect(output).not.toContain('UNPUBLISHED-MARKER')
  })

  it('fails the build for an invalid post', async () => {
    const root = makeRoot({ 'bad.md': post('') })

    await expect(buildOutput(root)).rejects.toThrow(/bad\.md: missing title/)
  })

  it('serves drafts in dev and reloads when content changes', async () => {
    const postsDir = path.join(makeRoot(draftAndPublished), 'content', 'posts')
    vi.stubEnv('UPDATES_POSTS_DIR', postsDir)
    const server = await createServer({
      root: repoRoot,
      configFile: false,
      logLevel: 'silent',
      plugins: [updatesContentPlugin()],
      server: { middlewareMode: true, ws: false },
    })

    try {
      const load = () => server.ssrLoadModule('/src/domain/updates/content.ts')
      const content = await load()

      expect(content['getPosts']()).toBe(content['getUpdatesContent']().posts)
      expect(content['getChangelog']()).toBe(content['getUpdatesContent']().changelog)
      expect(content['getPostBySlug']('secret-draft')).toMatchObject({ title: 'Hidden', draft: true })
      expect(content['getPostBySlug']('nonexistent')).toBeUndefined()

      const send = vi.spyOn(server.ws, 'send')
      server.watcher.emit('change', path.join(repoRoot, 'README.md'))
      for (const name of ['.gitkeep', 'later.md.swp', 'later.md~']) {
        server.watcher.emit('change', path.join(postsDir, name))
      }
      expect(send).not.toHaveBeenCalled()

      for (const event of ['add', 'change', 'unlink']) {
        send.mockClear()
        server.watcher.emit(event, path.join(postsDir, 'later.md'))
        expect(send).toHaveBeenCalledWith({ type: 'full-reload' })
      }

      writeFileSync(path.join(postsDir, 'later.md'), post('Later'))
      server.watcher.emit('add', path.join(postsDir, 'later.md'))
      expect((await load())['getPostBySlug']('later')).toMatchObject({ title: 'Later' })

      send.mockClear()
      server.watcher.emit('change', path.join(repoRoot, 'CHANGELOG.md'))
      expect(send).toHaveBeenCalledWith({ type: 'full-reload' })
    } finally {
      await server.close()
    }
  })
})
