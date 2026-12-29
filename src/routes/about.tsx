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
      <p className="lead">Design cutting boards and print the shop plan. No account; designs stay in this browser, and you can export them.</p>
      <p>Edit face or edge grain strips in inches or mm, count kerf, jointing, flattening and trim, and print a shop recipe.</p>
      <p>In early development. Planned, not built yet: end grain and offcut inventory.</p>
      <div><ButtonLink variant="outline" to="/design">Open Designer</ButtonLink></div>
    </div>
  ),
})
