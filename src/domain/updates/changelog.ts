import { assertSupportedLine, parseInlineMarkdown } from './markdown.ts'
import type { ChangelogCategory, ChangelogRelease } from './types.ts'

const RELEASE_HEADING = /^##\s+\[([^\]]+)\](?:\s+-\s+(\S+))?\s*$/

export function isValidIsoDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false

  const date = new Date(`${value}T00:00:00Z`)

  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(value)
}

export function parseChangelog(markdown: string, sourceFile = 'CHANGELOG.md'): ChangelogRelease[] {
  const releases: ChangelogRelease[] = []
  let release: ChangelogRelease | undefined
  let category: ChangelogCategory | undefined
  let item: { lines: string[]; lineNumber: number } | undefined

  const finishItem = () => {
    if (item) category?.items.push(parseInlineMarkdown(item.lines.join('\n'), sourceFile, item.lineNumber))
    item = undefined
  }

  markdown.replace(/^\uFEFF/, '').split(/\r?\n/).forEach((line, index) => {
    const lineNumber = index + 1
    const text = line.trim()

    if (!text) {
      finishItem()
      return
    }

    assertSupportedLine(line, sourceFile, lineNumber)

    if (/^##(?!#)/.test(line)) {
      finishItem()

      const [, version, date] = RELEASE_HEADING.exec(line) ?? []
      const isUnreleased = version?.toLowerCase() === 'unreleased'
      if (!version || (date !== undefined && (isUnreleased || !isValidIsoDate(date)))) {
        throw new Error(`${sourceFile}:${lineNumber}: invalid release heading or date "${text}"`)
      }

      release = { version, date: date ?? null, isUnreleased, categories: [] }
      releases.push(release)
      category = undefined
      return
    }

    // The title and introduction are not shown, but are still validated.
    if (!release) {
      parseInlineMarkdown(text, sourceFile, lineNumber)
      return
    }

    const heading = /^###\s+(.+)$/.exec(text)
    if (heading) {
      finishItem()
      category = { name: heading[1] ?? '', items: [] }
      release.categories.push(category)
      return
    }

    const bullet = /^[-*]\s+(.*)$/.exec(line)
    if (bullet && category) {
      finishItem()
      item = { lines: [(bullet[1] ?? '').trim()], lineNumber }
      return
    }

    if (item && !/^(?:```|#|>|\d+\.\s)/.test(text)) {
      item.lines.push(text)
      return
    }

    throw new Error(`${sourceFile}:${lineNumber}: unexpected content "${text}"`)
  })

  finishItem()

  return releases
}
