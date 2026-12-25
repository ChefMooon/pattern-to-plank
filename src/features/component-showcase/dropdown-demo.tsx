import { useState } from 'react'
import { CopyIcon, InfoIcon } from '@phosphor-icons/react'
import { DropdownMenu } from '@/components/ui/dropdown-menu'

export function DropdownDemo() {
  const [copies, setCopies] = useState(0)
  return (
    <section id="dropdowns" className="showcase__section" aria-labelledby="dropdowns-title">
      <div className="showcase__section-heading"><h2 id="dropdowns-title">Dropdown menus</h2><p>Group actions and links behind a button. Use arrow keys to move, type to find an item, and Escape to close.</p></div>
      <div className="action-row">
        <DropdownMenu label="Example actions" items={[
          { id: 'duplicate', label: 'Duplicate example', icon: <CopyIcon size={18} />, onSelect: () => setCopies((count) => count + 1) },
          { id: 'archive', label: 'Archive (unavailable)', disabled: true, onSelect: () => {} },
          { id: 'about', label: 'About this starter', icon: <InfoIcon size={18} />, href: '/about' },
          { id: 'controls', label: 'View form controls', href: '#form-controls' },
        ]} />
        <DropdownMenu label="Unavailable menu" disabled items={[]} />
      </div>
      <p role="status" className="text-muted">{copies ? `${copies} example ${copies === 1 ? 'copy' : 'copies'} created.` : 'No copies created yet.'}</p>
    </section>
  )
}
