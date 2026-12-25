import { createMemoryHistory, createRootRoute, createRouter, RouterContextProvider, RouterProvider } from '@tanstack/react-router'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { ReactNode } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { RouteError, RouteNotFound } from '@/components/route-states'
import { ThemeProvider } from '@/components/theme-provider'
import { parseChangelog } from '@/domain/updates/changelog'
import { parsePostFile } from '@/domain/updates/posts'
import type { Post } from '@/domain/updates/types'
import { routeTree } from '@/routeTree.gen'
import { PostPage } from './post-page'
import { UpdatesPage } from './updates-page'

const fixtures = vi.hoisted(() => ({ posts: [] as Post[] }))

vi.mock('@/domain/updates/content', async (importOriginal) => {
  const original = await importOriginal<typeof import('@/domain/updates/content')>()
  return {
    ...original,
    getPostBySlug: (slug: string) => fixtures.posts.find((post) => post.slug === slug),
  }
})

const changelog = parseChangelog(`# Changelog

## [Unreleased]

### Added

- A **bold** thing with \`code\`.

## [0.1.0] - 2026-01-15

### Fixed

- A dated fix.
`)

const published = parsePostFile('first-note.md', `---
title: First note
date: 2026-02-03
summary: A short summary.
---
# Top heading

### Smaller heading

#### Smallest heading

Read [about](/about), [the list](/updates), [a section](/about?from=post#top), [elsewhere](https://example.com) or [mail](mailto:a@example.com).

<script>window.hacked = true</script>

- one
- two

1. first

> quoted *words*

\`\`\`
const a = 1
\`\`\`

---
`)

const draft = parsePostFile('draft-note.md', `---
title: Draft note
date: 2026-02-04
summary: Not ready.
draft: true
---
Body.
`)

const contextRouter = createRouter({ routeTree: createRootRoute(), history: createMemoryHistory() })
const wrapper = ({ children }: { children: ReactNode }) => (
  <RouterContextProvider router={contextRouter}>{children}</RouterContextProvider>
)

function open(path: string) {
  const router = createRouter({
    routeTree,
    history: createMemoryHistory({ initialEntries: [path] }),
    defaultErrorComponent: RouteError,
    defaultNotFoundComponent: RouteNotFound,
  })
  render(
    <ThemeProvider>
      <RouterProvider router={router} />
    </ThemeProvider>,
  )
  return router
}

beforeEach(() => {
  fixtures.posts = []
  vi.spyOn(window, 'scrollTo').mockImplementation(() => {})
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener: () => {}, removeEventListener: () => {} }))
})
afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('updates page', () => {
  it('shows releases with their categories and inline formatting', () => {
    render(<UpdatesPage changelog={changelog} posts={[]} />, { wrapper })

    expect(screen.getByRole('heading', { level: 1, name: 'Updates' })).toBeInTheDocument()
    const [unreleased, dated] = within(screen.getByRole('region', { name: 'Changelog' })).getAllByRole('article')
    expect(within(unreleased!).getByRole('heading', { level: 3, name: 'Unreleased' })).toBeInTheDocument()
    expect(within(unreleased!).getByText('Unreleased')).toHaveClass('badge--info')
    expect(within(unreleased!).getByRole('heading', { level: 4, name: 'Added' })).toBeInTheDocument()
    expect(within(unreleased!).getByText('bold').tagName).toBe('STRONG')
    expect(within(unreleased!).getByText('code').tagName).toBe('CODE')
    expect(within(dated!).getByRole('heading', { level: 3, name: '0.1.0' })).toBeInTheDocument()
    expect(within(dated!).queryByText('Unreleased')).not.toBeInTheDocument()
    expect(within(dated!).getByText('2026-01-15')).toHaveAttribute('datetime', '2026-01-15')
  })

  it('shows the empty state when there are no posts', () => {
    render(<UpdatesPage changelog={changelog} posts={[]} />, { wrapper })

    const posts = screen.getByRole('region', { name: 'Posts' })
    expect(within(posts).getByText('No posts yet. Notes and longer write-ups will appear here as they are published.')).toBeInTheDocument()
    expect(within(posts).queryByRole('list')).not.toBeInTheDocument()
  })

  it('links each post and marks drafts', () => {
    render(<UpdatesPage changelog={changelog} posts={[draft, published]} />, { wrapper })

    const [first, second] = within(screen.getByRole('region', { name: 'Posts' })).getAllByRole('article')
    expect(within(first!).getByRole('link', { name: 'Draft note' })).toHaveAttribute('href', '/updates/draft-note')
    expect(within(first!).getByText('Draft')).toHaveClass('badge--warning')
    expect(within(second!).getByRole('link', { name: 'First note' })).toHaveAttribute('href', '/updates/first-note')
    expect(within(second!).queryByText('Draft')).not.toBeInTheDocument()
    expect(within(second!).getByText('2026-02-03')).toHaveClass('mono')
    expect(within(second!).getByText('A short summary.')).toBeInTheDocument()
  })
})

describe('post page', () => {
  it('renders the Markdown subset without executing raw HTML', () => {
    const { container } = render(<PostPage post={published} />, { wrapper })

    expect(screen.getByRole('heading', { level: 1, name: 'First note' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 2, name: 'Top heading' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 3, name: 'Smaller heading' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 4, name: 'Smallest heading' })).toBeInTheDocument()
    expect(container.querySelectorAll('.updates-prose ul > li')).toHaveLength(2)
    expect(container.querySelectorAll('.updates-prose ol > li')).toHaveLength(1)
    expect(container.querySelector('blockquote em')).toHaveTextContent('words')
    expect(container.querySelector('pre > code')).toHaveTextContent('const a = 1')
    expect(container.querySelectorAll('hr')).toHaveLength(2)
    expect(screen.getByRole('link', { name: 'about' })).toHaveAttribute('href', '/about')
    expect(screen.getByRole('link', { name: 'a section' })).toHaveAttribute('href', '/about?from=post#top')
    const external = screen.getByRole('link', { name: 'elsewhere' })
    expect(external).toHaveAttribute('target', '_blank')
    expect(external).toHaveAttribute('rel', 'noopener noreferrer')
    expect(screen.getByRole('link', { name: 'mail' })).not.toHaveAttribute('target')
    expect(container.querySelector('script')).toBeNull()
    expect(screen.getByText('<script>window.hacked = true</script>')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Back to Updates' })).toHaveAttribute('href', '/updates')
    expect(screen.getByRole('link', { name: 'All updates' })).toHaveAttribute('href', '/updates')
    expect(screen.queryByText('Draft')).not.toBeInTheDocument()
  })

  it('marks a draft', () => {
    render(<PostPage post={draft} />, { wrapper })

    expect(screen.getByText('Draft')).toHaveClass('badge--warning')
  })
})

describe('updates routes', () => {
  it('serves /updates with Updates current in the main navigation', async () => {
    open('/updates')

    expect(await screen.findByRole('heading', { level: 1, name: 'Updates' })).toBeInTheDocument()
    const navigation = screen.getByRole('navigation', { name: 'Main navigation' })
    expect(within(navigation).getAllByRole('link').map((link) => link.textContent))
      .toEqual(['Designer', 'Recipe', 'Updates', 'About', 'Components'])
    expect(within(navigation).getByRole('link', { name: 'Updates' })).toHaveAttribute('aria-current', 'page')
    await waitFor(() => expect(document.title).toBe('Updates | Pattern to Plank'))
  })

  it('serves a post by slug and keeps only the navigation link current', async () => {
    fixtures.posts = [published]
    open('/updates/first-note')

    expect(await screen.findByRole('heading', { level: 1, name: 'First note' })).toBeInTheDocument()
    const navigation = screen.getByRole('navigation', { name: 'Main navigation' })
    expect(within(navigation).getByRole('link', { name: 'Updates' })).toHaveAttribute('aria-current', 'page')
    for (const name of ['Back to Updates', 'All updates', 'the list']) {
      expect(screen.getByRole('link', { name })).not.toHaveAttribute('aria-current')
    }
    await waitFor(() => expect(document.title).toBe('First note | Pattern to Plank'))
  })

  it('keeps a written query in the address and follows it without a page load', async () => {
    const url = '/about?tag=a&tag=b&page=2#top'
    fixtures.posts = [parsePostFile('query.md', `---
title: Query
date: 2026-02-05
summary: Links.
---
[tagged](${url})
`)]
    const router = open('/updates/query')

    const link = await screen.findByRole('link', { name: 'tagged' })
    expect(link).toHaveAttribute('href', url)
    const push = vi.spyOn(router.history, 'push')
    await userEvent.setup().click(link)

    expect(push).toHaveBeenCalledWith(url)
    expect(await screen.findByRole('heading', { level: 1, name: 'About' })).toBeInTheDocument()
  })

  it('shows the 404 screen for an unknown post', async () => {
    open('/updates/nonexistent-post')

    expect(await screen.findByRole('heading', { name: 'Page not found' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Go home' })).toBeInTheDocument()
  })
})
