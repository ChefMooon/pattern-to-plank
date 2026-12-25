import { Link } from '@tanstack/react-router'
import { Badge } from '@/components/ui/badge'
import { getUpdatesContent } from '@/domain/updates/content'
import type { UpdatesContent } from '@/domain/updates/types'
import { InlineMarkdown } from './markdown-content'
import './updates.css'

export function UpdatesPage({
  changelog = getUpdatesContent().changelog,
  posts = getUpdatesContent().posts,
}: Partial<UpdatesContent>) {
  return (
    <div className="page-copy updates-page">
      <h1>Updates</h1>
      <p className="lead">Changes to Pattern to Plank and notes on how it is built.</p>

      <section aria-labelledby="updates-changelog" className="updates-section">
        <h2 id="updates-changelog">Changelog</h2>
        {changelog.map((release) => (
          <article key={release.version} className="updates-release">
            <div className="updates-meta">
              {/* The badge is the heading for unreleased changes, so the word shows once. */}
              <h3>{release.isUnreleased ? <Badge variant="info">Unreleased</Badge> : release.version}</h3>
              {release.date ? <time dateTime={release.date} className="mono">{release.date}</time> : null}
            </div>
            {release.categories.map((category, index) => (
              <div key={index} className="updates-category">
                <h4>{category.name}</h4>
                <ul className="updates-list">
                  {category.items.map((item, itemIndex) => <li key={itemIndex}><InlineMarkdown nodes={item} /></li>)}
                </ul>
              </div>
            ))}
          </article>
        ))}
      </section>

      <section aria-labelledby="updates-posts" className="updates-section">
        <h2 id="updates-posts">Posts</h2>
        {posts.length === 0 ? (
          <p className="updates-empty">No posts yet. Notes and longer write-ups will appear here as they are published.</p>
        ) : (
          <ul className="updates-post-list">
            {posts.map((post) => (
              <li key={post.slug}>
                <article className="updates-post-item">
                  <h3><Link to="/updates/$slug" params={{ slug: post.slug }}>{post.title}</Link></h3>
                  <div className="updates-meta">
                    <time dateTime={post.date} className="mono">{post.date}</time>
                    {post.draft ? <Badge variant="warning">Draft</Badge> : null}
                  </div>
                  <p>{post.summary}</p>
                </article>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  )
}
