import { createFileRoute } from '@tanstack/react-router'
import { BoardEditorPage } from '@/features/cutting-board/board-editor-page'

export const Route = createFileRoute('/design')({
  head: () => ({
    meta: [
      { title: 'Designer | Pattern to Plank' },
      { name: 'description', content: 'Design a cutting board from strips of wood. Private and account-free; your design stays on your device.' },
    ],
  }),
  component: BoardEditorPage,
})
