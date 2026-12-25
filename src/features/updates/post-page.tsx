import { Link } from '@tanstack/react-router'
import { ArrowLeft } from '@phosphor-icons/react'
import { Badge } from '@/components/ui/badge'
import { ButtonLink } from '@/components/ui/button-link'
import { Separator } from '@/components/ui/separator'
import type { Post } from '@/domain/updates/types'
import { MarkdownContent } from './markdown-content'
import './updates.css'

export function PostPage({ post }: { post: Post }) {
  return (
    <div className="page-copy updates-post-page">
      {/* Exact matching keeps the links back from being marked as the current page. */}
      <Link to="/updates" className="updates-back-link" activeOptions={{ exact: true }}>
        <ArrowLeft aria-hidden="true" weight="regular" />
        Back to Updates
      </Link>
      <article className="updates-post">
        <h1>{post.title}</h1>
        <div className="updates-meta">
          <time dateTime={post.date} className="mono">{post.date}</time>
          {post.draft ? <Badge variant="warning">Draft</Badge> : null}
        </div>
        <p className="lead">{post.summary}</p>
        <Separator aria-hidden="true" />
        <div className="updates-prose">
          <MarkdownContent blocks={post.body} />
        </div>
      </article>
      <div>
        <ButtonLink variant="outline" to="/updates" activeOptions={{ exact: true }}>All updates</ButtonLink>
      </div>
    </div>
  )
}
