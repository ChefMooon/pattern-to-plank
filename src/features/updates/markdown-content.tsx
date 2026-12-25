import { Link, useRouter } from '@tanstack/react-router'
import type { MarkdownBlock, MarkdownInline } from '@/domain/updates/types'

function InternalLink({ url, children }: { url: string; children: React.ReactNode }) {
  const router = useRouter()
  // The router takes the hash apart from the path.
  const { pathname, search, hash } = new URL(url, 'http://internal.invalid')

  if (!search) {
    return (
      <Link to={pathname} hash={hash.slice(1) || undefined} activeOptions={{ exact: true }}>
        {children}
      </Link>
    )
  }

  // Link would re-encode a query (repeated keys, numbers), so keep the written one.
  const path = router.buildLocation({ to: pathname })
  const href = (path.publicHref ?? path.href) + url.slice(url.indexOf('?'))
  const follow = (event: React.MouseEvent) => {
    // Modified clicks keep the browser's own behaviour, such as opening a new tab.
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
    event.preventDefault()
    router.history.push(href)
  }

  return <a href={href} onClick={follow}>{children}</a>
}

export function InlineMarkdown({ nodes }: { nodes: MarkdownInline[] }) {
  return nodes.map((node, index) => {
    switch (node.type) {
      case 'text':
        return node.value
      case 'strong':
        return <strong key={index}><InlineMarkdown nodes={node.children} /></strong>
      case 'em':
        return <em key={index}><InlineMarkdown nodes={node.children} /></em>
      case 'code':
        return <code key={index}>{node.value}</code>
      case 'link': {
        const children = <InlineMarkdown nodes={node.children} />
        if (node.url.startsWith('/')) return <InternalLink key={index} url={node.url}>{children}</InternalLink>
        if (/^https?:/i.test(node.url)) {
          return <a key={index} href={node.url} target="_blank" rel="noopener noreferrer">{children}</a>
        }
        return <a key={index} href={node.url}>{children}</a>
      }
    }
  })
}

export function MarkdownContent({ blocks }: { blocks: MarkdownBlock[] }) {
  return blocks.map((block, index) => {
    switch (block.type) {
      case 'heading': {
        const Heading = `h${block.level}` as const
        return <Heading key={index}><InlineMarkdown nodes={block.children} /></Heading>
      }
      case 'paragraph':
        return <p key={index}><InlineMarkdown nodes={block.children} /></p>
      case 'list': {
        const List = block.ordered ? 'ol' : 'ul'
        return (
          <List key={index}>
            {block.items.map((item, itemIndex) => <li key={itemIndex}><InlineMarkdown nodes={item} /></li>)}
          </List>
        )
      }
      case 'blockquote':
        return <blockquote key={index}><MarkdownContent blocks={block.children} /></blockquote>
      case 'code':
        return <pre key={index}><code>{block.value}</code></pre>
      case 'hr':
        return <hr key={index} />
    }
  })
}
