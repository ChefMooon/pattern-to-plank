import { createFileRoute } from '@tanstack/react-router'
import { ButtonLink } from '@/components/ui/button-link'

export const Route = createFileRoute('/about')({
  head: () => ({
    meta: [
      { title: 'About | Pattern to Plank' },
      { name: 'description', content: 'What Pattern to Plank is for and where it stands.' },
    ],
  }),
  component: () => (
    <div className="page-copy page-copy--narrow">
      <h1>About</h1>
      <p className="lead">Pattern to Plank is a private, account-free web app for hobby woodworkers: design a face or edge grain cutting board and get the plan to build it.</p>
      <p>It is in early development: offcut-first and end grain are not built yet. Your data stays on your device.</p>
      <div><ButtonLink variant="outline" to="/">Back home</ButtonLink></div>
    </div>
  ),
})
