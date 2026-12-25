import { createFileRoute } from '@tanstack/react-router'
import { ButtonLink } from '@/components/ui/button-link'

export const Route = createFileRoute('/about')({
  head: () => ({
    meta: [
      { title: 'About | Web Static Template' },
      { name: 'description', content: 'Learn about the tools and conventions in this web application starter.' },
    ],
  }),
  component: () => (
    <div className="page-copy page-copy--narrow">
      <h1>About this template</h1>
      <p className="lead">This starter gives you a practical foundation for an accessible, responsive single-page application. Replace this content with information about your project.</p>
      <div><ButtonLink variant="outline" to="/">Back home</ButtonLink></div>
    </div>
  ),
})
