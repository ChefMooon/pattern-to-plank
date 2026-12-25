import { createFileRoute, notFound } from '@tanstack/react-router'
import { getPostBySlug } from '@/domain/updates/content'
import { PostPage } from '@/features/updates/post-page'

export const Route = createFileRoute('/updates/$slug')({
  loader: ({ params }) => {
    const post = getPostBySlug(params.slug)
    if (!post) throw notFound()
    return post
  },
  head: ({ loaderData }) => ({
    meta: loaderData
      ? [
          { title: `${loaderData.title} | Pattern to Plank` },
          { name: 'description', content: loaderData.summary },
        ]
      : [],
  }),
  component: PostRoute,
})

// eslint-disable-next-line react-refresh/only-export-components
function PostRoute() {
  return <PostPage post={Route.useLoaderData()} />
}
