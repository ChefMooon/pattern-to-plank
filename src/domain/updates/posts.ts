import { isValidIsoDate } from './changelog.ts'
import { parseMarkdown } from './markdown.ts'
import type { Post } from './types.ts'

const KEYS = new Set(['title', 'date', 'summary', 'draft', 'slug'])
const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/

export function parsePostFile(filePath: string, raw: string): Post {
  const fail = (reason: string): never => {
    throw new Error(`${filePath}: ${reason}`)
  }

  const lines = raw.replace(/^\uFEFF/, '').split(/\r?\n/)
  if (lines[0]?.trimEnd() !== '---') fail('missing frontmatter (the file must start with "---")')

  const end = lines.findIndex((line, index) => index > 0 && line.trimEnd() === '---')
  if (end === -1) fail('unclosed frontmatter (no closing "---")')

  const fields = new Map<string, string>()
  for (const line of lines.slice(1, end)) {
    if (!line.trim()) continue

    const separator = line.indexOf(':')
    if (separator === -1) fail(`invalid frontmatter line "${line}"`)

    const key = line.slice(0, separator).trim()
    if (!KEYS.has(key)) fail(`unknown frontmatter key "${key}"`)
    if (fields.has(key)) fail(`duplicate frontmatter key "${key}"`)

    const value = line.slice(separator + 1).trim()
    fields.set(key, /^(["'])((?:(?!\1).)*)\1$/.exec(value)?.[2]?.trim() ?? value)
  }

  const required = (key: string): string => fields.get(key) || fail(`missing ${key}`)

  const title = required('title')
  const summary = required('summary')
  const date = required('date')
  if (!isValidIsoDate(date)) fail(`invalid date "${date}" (expected a real YYYY-MM-DD date)`)

  const draft = fields.get('draft') ?? 'false'
  if (draft !== 'true' && draft !== 'false') fail(`invalid draft value "${draft}" (expected true or false)`)

  const fileName = filePath.split(/[\\/]/).pop() ?? ''
  const slug = fields.get('slug') ?? fileName.replace(/\.md$/, '')
  if (!SLUG.test(slug)) fail(`invalid slug "${slug}" (use lowercase letters, digits and single hyphens)`)

  const bodyLines = lines.slice(end + 1)
  if (!bodyLines.join('').trim()) fail('empty body')

  // Blank lines in place of the frontmatter keep error line numbers true to the file.
  const body = parseMarkdown('\n'.repeat(end + 1) + bodyLines.join('\n'), filePath)

  return { slug, title, date, summary, draft: draft === 'true', body }
}

export function loadPostsFromFiles(
  files: Array<{ filePath: string; raw: string }>,
  options: { includeDrafts: boolean },
): Post[] {
  const seen = new Map<string, string>()

  // Every file is parsed and checked before drafts are removed, so a broken draft still fails.
  const posts = files.map(({ filePath, raw }) => {
    const post = parsePostFile(filePath, raw)
    const other = seen.get(post.slug)
    if (other !== undefined) throw new Error(`Duplicate slug "${post.slug}" in ${other} and ${filePath}`)
    seen.set(post.slug, filePath)

    return post
  })

  return posts
    .filter((post) => options.includeDrafts || !post.draft)
    .sort((a, b) => {
      if (a.date !== b.date) return a.date < b.date ? 1 : -1

      return a.slug < b.slug ? -1 : 1
    })
}
