import { createFileRoute } from '@tanstack/react-router'
import { ShowcasePage } from '@/features/component-showcase/showcase-page'

export const Route = createFileRoute('/components')({
  head: () => ({ meta: [
    { title: 'Components | Web Static Template' },
    { name: 'description', content: 'Native accessible form controls and reusable content components.' },
  ] }),
  component: ShowcasePage,
})
