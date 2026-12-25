import { createFileRoute } from '@tanstack/react-router'
import { ButtonLink } from '@/components/ui/button-link'

export const Route = createFileRoute('/')({
  head: () => ({
    meta: [
      { title: 'Home | Pattern to Plank' },
      { name: 'description', content: 'A private, account-free web app for hobby woodworkers to design cutting boards. In early development.' },
    ],
  }),
  component: () => (
    <div className="page-copy">
      <h1>Pattern to Plank</h1>
      <p className="lead">A web app for hobby woodworkers to design cutting boards and plan how to build them. It is in early development, and the design tools are not available yet.</p>
      <div><ButtonLink to="/about">About this app</ButtonLink></div>
    </div>
  ),
})
