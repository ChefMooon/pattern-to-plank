import { updatesContent } from 'virtual:updates-content'

import type { ChangelogRelease, Post, UpdatesContent } from './types.ts'

export function getUpdatesContent(): UpdatesContent {
  return updatesContent
}

export function getChangelog(): ChangelogRelease[] {
  return updatesContent.changelog
}

export function getPosts(): Post[] {
  return updatesContent.posts
}

export function getPostBySlug(slug: string): Post | undefined {
  return updatesContent.posts.find((post) => post.slug === slug)
}
