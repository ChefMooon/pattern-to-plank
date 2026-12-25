import { createFileRoute } from '@tanstack/react-router'
import { RecipePage } from '@/features/cutting-board/recipe-page'

export const Route = createFileRoute('/recipe')({
  head: () => ({
    meta: [
      { title: 'Recipe | Pattern to Plank' },
      { name: 'description', content: 'The strip list, material, stock layouts and build steps for your cutting board, ready to print.' },
    ],
  }),
  component: RecipePage,
})
