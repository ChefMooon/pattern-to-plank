import { createFileRoute } from '@tanstack/react-router'
import { ButtonLink } from '@/components/ui/button-link'

export const Route = createFileRoute('/')({
  head: () => ({
    meta: [
      { title: 'Home | Web Static Template' },
      { name: 'description', content: 'Start building your next accessible static web application.' },
    ],
  }),
  component: () => (
    <div className="page-copy">
      <h1>A thoughtful starting point for your next site</h1>
      <p className="lead">Build accessible, responsive static web apps with React, TanStack Router, and vanilla CSS.</p>
      <div><ButtonLink to="/about">Explore the template</ButtonLink></div>
    </div>
  ),
})
