import { describe, expect, it } from 'vitest'

import { isValidIsoDate, parseChangelog } from './changelog.ts'
import { parseInlineMarkdown, parseMarkdown } from './markdown.ts'
import { loadPostsFromFiles, parsePostFile } from './posts.ts'
import type { MarkdownInline } from './types.ts'

const text = (value: string): MarkdownInline => ({ type: 'text', value })

function post(fields: Record<string, string> = {}, body = 'Body text.'): string {
  const merged = { title: 'A title', date: '2026-12-25', summary: 'A summary', ...fields }
  const header = Object.entries(merged)
    .filter(([, value]) => value !== '')
    .map(([key, value]) => `${key}: ${value}`)

  return ['---', ...header, '---', '', body].join('\n')
}

const file = (name: string, fields?: Record<string, string>) => ({
  filePath: `content/posts/${name}.md`,
  raw: post(fields),
})

describe('parseChangelog', () => {
  it('parses releases, categories, wrapped items and inline formatting', () => {
    const releases = parseChangelog([
      '# Changelog',
      '',
      'Format based on [Keep a Changelog](https://keepachangelog.com/).',
      '',
      '## [Unreleased]',
      '',
      '### Added',
      '',
      '- A **bold** `code` item with a [link](/about)',
      '  that wraps.',
      '',
      '### Changed',
      '',
      '- Second.',
      '',
      '## [0.1.0] - 2026-12-25',
      '',
      '### Fixed',
      '',
      '- Third.',
      '',
      '## [0.0.1]',
    ].join('\r\n'))

    expect(releases).toEqual([
      {
        version: 'Unreleased',
        date: null,
        isUnreleased: true,
        categories: [
          {
            name: 'Added',
            items: [[
              text('A '),
              { type: 'strong', children: [text('bold')] },
              text(' '),
              { type: 'code', value: 'code' },
              text(' item with a '),
              { type: 'link', url: '/about', children: [text('link')] },
              text(' that wraps.'),
            ]],
          },
          { name: 'Changed', items: [[text('Second.')]] },
        ],
      },
      { version: '0.1.0', date: '2026-12-25', isUnreleased: false, categories: [{ name: 'Fixed', items: [[text('Third.')]] }] },
      { version: '0.0.1', date: null, isUnreleased: false, categories: [] },
    ])
  })

  it.each(['2026-02-30', '2026-13-01', 'not-a-date'])('rejects the release date %s', (date) => {
    expect(() => parseChangelog(`# Changelog\n\n## [0.1.0] - ${date}`, 'CHANGELOG.md'))
      .toThrow(`CHANGELOG.md:3: invalid release heading or date "## [0.1.0] - ${date}"`)
  })

  it('ignores a leading byte order mark', () => {
    expect(parseChangelog('\uFEFF## [Unreleased]')).toEqual([
      { version: 'Unreleased', date: null, isUnreleased: true, categories: [] },
    ])
  })

  it('rejects content it would otherwise drop', () => {
    expect(() => parseChangelog('## [Unreleased]\n\nA loose paragraph.'))
      .toThrow('CHANGELOG.md:3: unexpected content')
  })

  it.each([
    ['- ![alt](https://example.com/a.png)', 'image'],
    ['- | a | b |', 'table'],
    ['| a | b |', 'table'],
    ['  - nested', 'nested or indented list'],
    ['[ref]: https://example.com', 'link reference definition'],
    ['- A note[^1]', 'footnote'],
    ['- [bad](javascript:alert)', 'disallowed link URL "javascript:alert"'],
  ])('rejects %j with the file, line and construct', (line, construct) => {
    const markdown = `## [Unreleased]\n### Added\n- Fine.\n${line}`

    expect(() => parseChangelog(markdown, 'CHANGELOG.md')).toThrow('CHANGELOG.md:4:')
    expect(() => parseChangelog(markdown, 'CHANGELOG.md')).toThrow(construct)
  })

  it('rejects unsupported constructs in the introduction', () => {
    expect(() => parseChangelog('# Changelog\n![badge](/a.png)')).toThrow('CHANGELOG.md:2: unsupported image')
  })
})

describe('isValidIsoDate', () => {
  it('accepts only real calendar dates', () => {
    expect(isValidIsoDate('2028-02-29')).toBe(true)
    expect(isValidIsoDate('2026-02-29')).toBe(false)
    expect(isValidIsoDate('2026-1-01')).toBe(false)
  })
})

describe('parseMarkdown', () => {
  it('parses every supported block', () => {
    const blocks = parseMarkdown([
      '# One',
      '## Two',
      '### Three ###',
      '#### Four in C#',
      '',
      'A paragraph',
      'on two lines.',
      '',
      '- a',
      '  wrapped',
      '* b',
      '',
      '1. first',
      '',
      '2. second',
      '> quoted',
      '> more',
      '```ts',
      '  - not a list | ![x](y)',
      '```',
      '---',
    ].join('\n'), 'post.md')

    expect(blocks).toEqual([
      { type: 'heading', level: 2, children: [text('One')] },
      { type: 'heading', level: 2, children: [text('Two')] },
      { type: 'heading', level: 3, children: [text('Three')] },
      { type: 'heading', level: 4, children: [text('Four in C#')] },
      { type: 'paragraph', children: [text('A paragraph on two lines.')] },
      { type: 'list', ordered: false, items: [[text('a wrapped')], [text('b')]] },
      { type: 'list', ordered: true, items: [[text('first')], [text('second')]] },
      { type: 'blockquote', children: [{ type: 'paragraph', children: [text('quoted more')] }] },
      { type: 'code', lang: 'ts', value: '  - not a list | ![x](y)' },
      { type: 'hr' },
    ])
  })

  it('parses inline formatting, including nesting', () => {
    expect(parseInlineMarkdown('**bold** *italic* `a*b` [out](https://example.com/a_(b)) ***both***', 'post.md')).toEqual([
      { type: 'strong', children: [text('bold')] },
      text(' '),
      { type: 'em', children: [text('italic')] },
      text(' '),
      { type: 'code', value: 'a*b' },
      text(' '),
      { type: 'link', url: 'https://example.com/a_(b)', children: [text('out')] },
      text(' '),
      { type: 'strong', children: [{ type: 'em', children: [text('both')] }] },
    ])
  })

  it('leaves unmatched delimiters as text', () => {
    expect(parseInlineMarkdown('5 * 3, a `tick and [brackets]', 'post.md'))
      .toEqual([text('5 * 3, a `tick and [brackets]')])
  })

  it.each(['<script>alert(1)</script>', '<img src=x onerror=alert(1)>'])('keeps raw HTML %s as literal text', (html) => {
    expect(parseMarkdown(html, 'post.md')).toEqual([{ type: 'paragraph', children: [text(html)] }])
  })

  it.each(['/', '/about', '/updates/my-post', 'https://example.com', 'http://example.com', 'mailto:a@example.com'])(
    'accepts the link URL %s',
    (url) => {
      expect(parseInlineMarkdown(`[go](${url})`, 'post.md')).toEqual([{ type: 'link', url, children: [text('go')] }])
    },
  )

  it.each([
    '//example.com',
    '/\\example.com',
    '/\t/example.com',
    'javascript:alert(1)',
    'data:text/html,hi',
    'vbscript:run',
    'about',
  ])('rejects the link URL %j', (url) => {
    expect(() => parseInlineMarkdown(`[go](${url})`, 'post.md', 7)).toThrow(`post.md:7: disallowed link URL "${url}"`)
  })

  it.each([
    ['![alt](https://example.com/a.png)', 'image'],
    ['| a | b |', 'table'],
    ['a | b\n--|--', 'table'],
    ['- item\n  - nested', 'nested or indented list'],
    ['- - nested', 'nested or indented list'],
    ['[ref]: https://example.com', 'link reference definition'],
    ['A note[^1]', 'footnote'],
    ['[^1]: The note', 'footnote'],
    ['##### Five', 'heading deeper than ####'],
    ['```\nopen', 'code fence'],
    ['> ![alt](/a.png)', 'image'],
  ])('rejects %j', (markdown, construct) => {
    expect(() => parseMarkdown(markdown, 'post.md')).toThrow(/^post\.md:\d+: /)
    expect(() => parseMarkdown(markdown, 'post.md')).toThrow(construct)
  })

  it('ignores a leading byte order mark', () => {
    expect(parseMarkdown('\uFEFF## Title', 'post.md')).toEqual([{ type: 'heading', level: 2, children: [text('Title')] }])
  })

  it('rejects an indented list in multi-line inline input', () => {
    expect(() => parseInlineMarkdown('a\n  - nested', 'post.md')).toThrow('post.md:2: unsupported nested or indented list')
  })

  it('reports the line of a construct inside a wrapped paragraph', () => {
    expect(() => parseMarkdown('one\ntwo ![a](/a.png)', 'post.md')).toThrow('post.md:2: unsupported image')
  })
})

describe('parsePostFile', () => {
  it('reads frontmatter, strips quotes and defaults the slug and draft', () => {
    expect(parsePostFile('content/posts/first-post.md', post({ title: '"Quoted: title"', summary: "'S'" }))).toEqual({
      slug: 'first-post',
      title: 'Quoted: title',
      date: '2026-12-25',
      summary: 'S',
      draft: false,
      body: [{ type: 'paragraph', children: [text('Body text.')] }],
    })
  })

  it.each(['"A" and "B"', "'A' and 'B'"])('keeps the quotes in %s as written', (title) => {
    expect(parsePostFile('a.md', post({ title })).title).toBe(title)
  })

  it('ignores a leading byte order mark', () => {
    expect(parsePostFile('a.md', `\uFEFF${post()}`).title).toBe('A title')
  })

  it('rejects a duplicate frontmatter key', () => {
    const raw = post().replace('title: A title', 'title: A title\ntitle: Again')

    expect(() => parsePostFile('content/posts/a.md', raw)).toThrow('content/posts/a.md: duplicate frontmatter key "title"')
  })

  it('accepts an explicit slug and draft values', () => {
    expect(parsePostFile('a.md', post({ slug: 'other', draft: 'true' }))).toMatchObject({ slug: 'other', draft: true })
    expect(parsePostFile('a.md', post({ draft: 'false' })).draft).toBe(false)
  })

  it.each([
    ['Body only.', 'missing frontmatter'],
    ['---\ntitle: x\nBody', 'unclosed frontmatter'],
    [post({ author: 'x' }), 'unknown frontmatter key "author"'],
    [post({ title: '' }), 'missing title'],
    [post({ summary: '' }), 'missing summary'],
    [post({ date: '' }), 'missing date'],
    [post({ date: '2026-02-30' }), 'invalid date "2026-02-30"'],
    [post({ draft: 'yes' }), 'invalid draft value "yes"'],
    [post({}, '  '), 'empty body'],
    [post({ slug: 'Bad_Slug' }), 'invalid slug "Bad_Slug"'],
  ])('rejects %j', (raw, reason) => {
    expect(() => parsePostFile('content/posts/a.md', raw)).toThrow(`content/posts/a.md: ${reason}`)
  })

  it('reports body errors with the line number in the file', () => {
    expect(() => parsePostFile('content/posts/a.md', post({}, '| a |'))).toThrow('content/posts/a.md:7: unsupported table')
  })
})

describe('loadPostsFromFiles', () => {
  const files = [
    file('old', { date: '2026-01-01' }),
    file('beta'),
    file('alpha'),
    file('hidden', { draft: 'true' }),
  ]

  it('sorts newest first, then by slug, and excludes drafts', () => {
    expect(loadPostsFromFiles(files, { includeDrafts: false }).map((entry) => entry.slug))
      .toEqual(['alpha', 'beta', 'old'])
  })

  it('includes drafts on request', () => {
    expect(loadPostsFromFiles(files, { includeDrafts: true }).map((entry) => entry.slug))
      .toEqual(['alpha', 'beta', 'hidden', 'old'])
  })

  it('still fails on a broken draft', () => {
    const broken = [file('bad', { draft: 'true', date: '2026-02-30' })]

    expect(() => loadPostsFromFiles(broken, { includeDrafts: false })).toThrow('content/posts/bad.md: invalid date')
  })

  it('names both files for a duplicate slug', () => {
    const duplicates = [file('one', { slug: 'same' }), file('two', { slug: 'same', draft: 'true' })]

    expect(() => loadPostsFromFiles(duplicates, { includeDrafts: false }))
      .toThrow('Duplicate slug "same" in content/posts/one.md and content/posts/two.md')
  })
})
