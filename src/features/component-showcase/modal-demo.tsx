import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { Modal } from '@/components/ui/modal'

export function ModalDemo() {
  const [open, setOpen] = useState(false)
  return (
    <section id="modals" className="showcase__section" aria-labelledby="modals-title">
      <div className="showcase__section-heading"><h2 id="modals-title">Modals</h2><p>A focused dialog with a title, description, and footer actions. Close with Escape, the backdrop, or a button.</p></div>
      <div><Button onClick={() => setOpen(true)}>Open example modal</Button></div>
      <Modal open={open} onClose={() => setOpen(false)} title="Example modal" subtitle="Keep a focused task in context."
        footer={<Button onClick={() => setOpen(false)}>Done</Button>}>
        <p>Background content stays inactive while this dialog is open. Closing returns focus to the button that opened it.</p>
      </Modal>
    </section>
  )
}
