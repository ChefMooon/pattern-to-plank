import { createFileRoute } from '@tanstack/react-router'
import { UpdatesPage } from '@/features/updates/updates-page'

export const Route = createFileRoute('/updates/')({
  head: () => ({
    meta: [
      { title: 'Updates | Pattern to Plank' },
      { name: 'description', content: 'Changes to Pattern to Plank and notes on how it is built.' },
    ],
  }),
  component: () => <UpdatesPage />,
})
