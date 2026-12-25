import type { MarkdownBlock, MarkdownInline } from './types.ts'

const FENCE = /^\s*(`{3,})\s*([^`]*)$/
const HEADING = /^ {0,3}(#{1,6})\s+(.*)$/
const RULE = /^ {0,3}---+\s*$/
const QUOTE = /^ {0,3}>\s?/
const UNORDERED_ITEM = /^[-*]\s+(.*)$/
const ORDERED_ITEM = /^\d+\.\s+(.*)$/

function fail(sourceFile: string, lineNumber: number, reason: string): never {
  throw new Error(`${sourceFile}:${lineNumber}: ${reason}`)
}

/** Rejects unsupported constructs that can be recognised from one line outside a code fence. */
export function assertSupportedLine(line: string, sourceFile: string, lineNumber: number): void {
  const text = line.trim()

  if ((text.length > 1 && text.startsWith('|') && text.endsWith('|')) || (text.includes('|') && /^[\s:|-]*-[\s:|-]*$/.test(text))) {
    fail(sourceFile, lineNumber, 'unsupported table')
  }
  if (/^\[\^[^\]]*\]:/.test(text)) fail(sourceFile, lineNumber, 'unsupported footnote')
  if (/^\[[^\]]+\]:/.test(text)) fail(sourceFile, lineNumber, 'unsupported link reference definition')
  if (/^\s+(?:[-*+]|\d+[.)])\s/.test(line) || /^(?:[-*+]|\d+\.)\s+(?:[-*+]|\d+\.)\s/.test(line)) {
    fail(sourceFile, lineNumber, 'unsupported nested or indented list')
  }
}

function isAllowedUrl(url: string): boolean {
  // Browsers drop tabs and newlines from URLs, which could turn "/<tab>/host" into "//host".
  if (/[\s\p{Cc}]/u.test(url)) return false

  return /^(?:https?|mailto):/i.test(url) || url === '/' || /^\/[^/\\]/.test(url)
}

function runLength(input: string, start: number): number {
  let end = start
  while (input[end] === input[start]) end += 1

  return end - start
}

function readCodeSpan(input: string, start: number): { value: string; end: number } | null {
  const length = runLength(input, start)

  for (let index = start + length; index < input.length; index += 1) {
    if (input[index] !== '`') continue

    const closing = runLength(input, index)
    if (closing === length) {
      let value = input.slice(start + length, index).replaceAll('\n', ' ')
      if (value.startsWith(' ') && value.endsWith(' ') && value.trim()) value = value.slice(1, -1)

      return { value, end: index + length }
    }
    index += closing - 1
  }

  return null
}

function findPair(input: string, start: number, open: string, close: string): number {
  let depth = 0

  for (let index = start; index < input.length; index += 1) {
    if (input[index] === open) depth += 1
    else if (input[index] === close) {
      depth -= 1
      if (depth === 0) return index
    }
  }

  return -1
}

function readLink(input: string, start: number): { labelEnd: number; url: string; end: number } | null {
  const labelEnd = findPair(input, start, '[', ']')
  if (labelEnd === -1 || input[labelEnd + 1] !== '(') return null

  const urlEnd = findPair(input, labelEnd + 1, '(', ')')
  if (urlEnd === -1) return null

  return { labelEnd, url: input.slice(labelEnd + 2, urlEnd).trim(), end: urlEnd + 1 }
}

/** Returns where the closing `*` or `**` starts, or -1 when the delimiter is never closed. */
function findClosing(input: string, from: number, end: number, size: 1 | 2): number {
  for (let index = from; index < end; index += 1) {
    if (input[index] === '`') {
      index = (readCodeSpan(input, index)?.end ?? index + runLength(input, index)) - 1
    } else if (input[index] === '[') {
      index = (readLink(input, index)?.end ?? index + 1) - 1
    } else if (input[index] === '*') {
      const length = Math.min(runLength(input, index), end - index)
      const closes = size === 2 ? length >= 2 : length % 2 === 1
      if (closes && index > from && !/\s/.test(input[index - 1] ?? '')) return index + length - size
      index += length - 1
    }
  }

  return -1
}

export function parseInlineMarkdown(input: string, sourceFile: string, lineNumber = 1): MarkdownInline[] {
  const lineAt = (position: number) => lineNumber + input.slice(0, position).split('\n').length - 1

  input.split('\n').forEach((line, index) => assertSupportedLine(line, sourceFile, lineNumber + index))

  function parseRange(start: number, end: number): MarkdownInline[] {
    const nodes: MarkdownInline[] = []
    let text = ''
    let index = start

    const push = (node: MarkdownInline) => {
      if (text) nodes.push({ type: 'text', value: text.replaceAll('\n', ' ') })
      text = ''
      nodes.push(node)
    }

    while (index < end) {
      const rest = input.slice(index, end)
      const character = input[index]

      if (character === '`') {
        const span = readCodeSpan(input, index)
        if (span && span.end <= end) {
          push({ type: 'code', value: span.value })
          index = span.end
          continue
        }

        const length = runLength(input, index)
        text += input.slice(index, index + length)
        index += length
        continue
      }

      if (/^!\[(?:[^[\]]|\[[^\]]*\])*\][([]/.test(rest)) fail(sourceFile, lineAt(index), 'unsupported image')
      if (/^\[\^[^\]\s]*\]/.test(rest)) fail(sourceFile, lineAt(index), 'unsupported footnote')

      if (character === '[') {
        const link = readLink(input, index)
        if (link && link.end <= end) {
          if (!isAllowedUrl(link.url)) fail(sourceFile, lineAt(index), `disallowed link URL "${link.url}"`)
          push({ type: 'link', url: link.url, children: parseRange(index + 1, link.labelEnd) })
          index = link.end
          continue
        }
      }

      if (character === '*') {
        const size = input[index + 1] === '*' ? 2 : 1
        const from = index + size
        const closing = from < end && !/\s/.test(input[from] ?? '') ? findClosing(input, from, end, size) : -1
        if (closing !== -1) {
          push({ type: size === 2 ? 'strong' : 'em', children: parseRange(from, closing) })
          index = closing + size
          continue
        }

        text += input.slice(index, from)
        index = from
        continue
      }

      text += character
      index += 1
    }

    if (text) nodes.push({ type: 'text', value: text.replaceAll('\n', ' ') })

    return nodes
  }

  return parseRange(0, input.length)
}

function startsBlock(line: string): boolean {
  return FENCE.test(line) || HEADING.test(line) || RULE.test(line) || QUOTE.test(line)
}

function parseBlocks(lines: string[], sourceFile: string, firstLineNumber: number): MarkdownBlock[] {
  const blocks: MarkdownBlock[] = []
  let index = 0

  while (index < lines.length) {
    const line = lines[index] ?? ''
    const lineNumber = firstLineNumber + index

    if (!line.trim()) {
      index += 1
      continue
    }

    const fence = FENCE.exec(line)
    if (fence) {
      const [, marker = '', info = ''] = fence
      const closing = new RegExp(`^\\s*\`{${marker.length},}\\s*$`)
      const end = lines.findIndex((candidate, position) => position > index && closing.test(candidate))
      if (end === -1) fail(sourceFile, lineNumber, 'unclosed code fence')

      const lang = info.trim().split(/\s+/)[0]
      blocks.push({ type: 'code', ...(lang ? { lang } : {}), value: lines.slice(index + 1, end).join('\n') })
      index = end + 1
      continue
    }

    assertSupportedLine(line, sourceFile, lineNumber)

    const heading = HEADING.exec(line)
    if (heading) {
      const [, hashes = '', title = ''] = heading
      if (hashes.length > 4) fail(sourceFile, lineNumber, 'unsupported heading deeper than ####')

      const level = hashes.length === 1 ? 2 : (hashes.length as 2 | 3 | 4)
      const text = title.replace(/\s+#+\s*$/, '').trim()
      blocks.push({ type: 'heading', level, children: parseInlineMarkdown(text, sourceFile, lineNumber) })
      index += 1
      continue
    }

    if (RULE.test(line)) {
      blocks.push({ type: 'hr' })
      index += 1
      continue
    }

    if (QUOTE.test(line)) {
      const quoted: string[] = []
      while (QUOTE.test(lines[index] ?? '')) {
        quoted.push((lines[index] ?? '').replace(QUOTE, ''))
        index += 1
      }
      blocks.push({ type: 'blockquote', children: parseBlocks(quoted, sourceFile, lineNumber) })
      continue
    }

    const ordered = ORDERED_ITEM.test(line)
    const itemPattern = ordered ? ORDERED_ITEM : UNORDERED_ITEM
    if (itemPattern.test(line)) {
      const items: MarkdownInline[][] = []
      let match = itemPattern.exec(line)

      while (match) {
        const start = firstLineNumber + index
        const parts = [(match[1] ?? '').trim()]
        index += 1

        // Wrapped lines belong to the item until a blank line or another block.
        while (index < lines.length) {
          const next = lines[index] ?? ''
          if (!next.trim() || startsBlock(next) || UNORDERED_ITEM.test(next) || ORDERED_ITEM.test(next)) break
          assertSupportedLine(next, sourceFile, firstLineNumber + index)
          parts.push(next.trim())
          index += 1
        }
        items.push(parseInlineMarkdown(parts.join('\n'), sourceFile, start))

        let following = index
        while (following < lines.length && !(lines[following] ?? '').trim()) following += 1
        const nextLine = lines[following] ?? ''
        match = RULE.test(nextLine) ? null : itemPattern.exec(nextLine)
        if (match) {
          assertSupportedLine(nextLine, sourceFile, firstLineNumber + following)
          index = following
        }
      }

      blocks.push({ type: 'list', ordered, items })
      continue
    }

    const paragraph = [line.trim()]
    index += 1
    while (index < lines.length) {
      const next = lines[index] ?? ''
      // Only a list starting at 1 interrupts a paragraph, so a wrapped "2026. " stays prose.
      if (!next.trim() || startsBlock(next) || UNORDERED_ITEM.test(next) || /^1\.\s/.test(next)) break
      assertSupportedLine(next, sourceFile, firstLineNumber + index)
      paragraph.push(next.trim())
      index += 1
    }
    blocks.push({ type: 'paragraph', children: parseInlineMarkdown(paragraph.join('\n'), sourceFile, lineNumber) })
  }

  return blocks
}

export function parseMarkdown(input: string, sourceFile: string): MarkdownBlock[] {
  return parseBlocks(input.replace(/^\uFEFF/, '').split(/\r?\n/), sourceFile, 1)
}
