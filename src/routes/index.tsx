import { createFileRoute } from '@tanstack/react-router'
import { HomePage } from '@/features/cutting-board/home-page'

export const Route = createFileRoute('/')({
  head: () => ({
    meta: [
      { title: 'Home | Pattern to Plank' },
      { name: 'description', content: 'Open or start a cutting board design. Saved in this browser, no account.' },
    ],
  }),
  component: HomePage,
})
