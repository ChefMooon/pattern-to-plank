// The designs saved on this device: open, rename, duplicate, delete, export, import and start new ones.
import { Copy, DownloadSimple, FolderOpen, Plus, Trash, UploadSimple } from '@phosphor-icons/react'
import { useId, useRef, useState, type ChangeEvent, type FormEvent } from 'react'
import { Alert } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Field } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { Modal } from '@/components/ui/modal'
import type { CuttingBoardDesignV1 } from '@/domain/cutting-board/types'
import { repeatable, useBoardStore } from './board-store'
import { boardSize, GRAIN_LABEL, StarterPicker } from './starter-picker'

/** Shown when the browser cannot read a chosen file. */
export const UNREADABLE_FILE = 'This file could not be read. Choose it again.'

/** Hands text to the browser as a file download. */
// eslint-disable-next-line react-refresh/only-export-components
export function downloadText(filename: string, text: string) {
  const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }))
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  link.click()
  // Revoked after the click has had a turn to start the download.
  setTimeout(() => URL.revokeObjectURL(url))
}

const fileName = (name: string) => `${name.toLowerCase().replace(/[^\p{L}\p{M}\p{N}]+/gu, '-').replace(/^-+|-+$/g, '') || 'board'}.p2p.json`

// eslint-disable-next-line react-refresh/only-export-components
export function updatedText(updatedAt: string) {
  const date = new Date(updatedAt)
  return Number.isNaN(date.getTime()) ? 'unknown' : date.toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })
}

/** A file chooser's own cancel event bubbles, and the dialog would take it for Escape. */
function keepCancelInside(input: HTMLInputElement | null) {
  if (!input) return
  const stop = (event: Event) => event.stopPropagation()
  input.addEventListener('cancel', stop)
  return () => input.removeEventListener('cancel', stop)
}

function DesignRow({ design, isOpen, onOpen, onStatus, onDeleted }: {
  design: CuttingBoardDesignV1
  isOpen: boolean
  onOpen: () => void
  /** `saves` is false for an action that writes nothing to the device. */
  onStatus: (message: string, saves?: boolean) => void
  onDeleted: () => void
}) {
  const { renameDesign, duplicateDesign, deleteDesign, exportDesign } = useBoardStore()
  const [mode, setMode] = useState<'idle' | 'rename' | 'delete'>('idle')
  const [name, setName] = useState('')
  const [error, setError] = useState<string>()
  const nameId = useId()
  /** The button to focus again once the inline step that replaced it is gone. */
  const returnTo = useRef<'rename' | 'delete' | null>(null)
  const restoreFocus = (from: 'rename' | 'delete') => (button: HTMLButtonElement | null) => {
    if (!button || returnTo.current !== from) return
    returnTo.current = null
    button.focus()
  }

  function close(from: 'rename' | 'delete') {
    returnTo.current = from
    setMode('idle')
  }

  function rename(event: FormEvent) {
    event.preventDefault()
    const next = name.trim()
    if (!next) return setError('Enter a name for this design.')
    if (next !== design.name) {
      renameDesign(design.id, next)
      onStatus(`Renamed to ${next}.`)
    }
    close('rename')
  }

  return (
    <li
      className="designs__item"
      aria-labelledby={nameId}
      // Focusable by pointer, so a click on the row's text keeps Escape inside an inline step.
      tabIndex={-1}
      onKeyDown={(event) => {
        if (event.key !== 'Escape' || mode === 'idle') return
        // Preventing the key press also stops the dialog's cancel event.
        event.preventDefault()
        close(mode)
      }}
    >
      <div className="designs__title">
        <h4 id={nameId}>{design.name}</h4>
        {isOpen && <Badge>Current</Badge>}
      </div>
      <p className="designs__facts">
        <span>{GRAIN_LABEL[design.grain]}</span>
        <span className="mono">{boardSize(design)}</span>
        <span>Last updated <time className="mono" dateTime={design.updatedAt}>{updatedText(design.updatedAt)}</time></span>
      </p>
      {mode === 'idle' && (
        <div className="designs__actions designs__row-actions">
          <Button aria-describedby={nameId} onClick={onOpen}><FolderOpen aria-hidden="true" />Open</Button>
          <Button
            ref={restoreFocus('rename')}
            variant="outline"
            aria-describedby={nameId}
            onClick={() => {
              setName(design.name)
              setError(undefined)
              setMode('rename')
            }}
          >
            Rename
          </Button>
          <Button
            variant="outline"
            aria-describedby={nameId}
            onClick={() => {
              duplicateDesign(design.id)
              onStatus(`Duplicated ${design.name}.`)
            }}
          >
            <Copy aria-hidden="true" />Duplicate
          </Button>
          <Button
            variant="outline"
            aria-describedby={nameId}
            onClick={() => {
              const text = exportDesign(design.id)
              if (text === null) return
              downloadText(fileName(design.name), text)
              onStatus(`Exported ${design.name}.`, false)
            }}
          >
            <DownloadSimple aria-hidden="true" />Export JSON
          </Button>
          <Button ref={restoreFocus('delete')} variant="outline" aria-describedby={nameId} onClick={() => setMode('delete')}>
            <Trash aria-hidden="true" />Delete
          </Button>
        </div>
      )}
      {mode === 'rename' && (
        <form className="designs__rename" onSubmit={rename} noValidate>
          <Field label="Design name" error={error}>
            <Input
              autoFocus
              autoComplete="off"
              value={name}
              onChange={(event) => {
                setName(event.target.value)
                setError(undefined)
              }}
            />
          </Field>
          <div className="designs__actions">
            <Button type="submit">Save</Button>
            <Button variant="outline" onClick={() => close('rename')}>Cancel</Button>
          </div>
        </form>
      )}
      {mode === 'delete' && (
        <div className="designs__actions" role="group" aria-label={`Delete '${design.name}'?`}>
          <p className="designs__question">Delete '{design.name}'?</p>
          <Button
            variant="destructive"
            onClick={() => {
              deleteDesign(design.id)
              onStatus(`Deleted ${design.name}.`)
              onDeleted()
            }}
          >
            Confirm
          </Button>
          <Button autoFocus variant="outline" onClick={() => close('delete')}>Cancel</Button>
        </div>
      )}
    </li>
  )
}

/** Mounted only while open, so inline steps and messages start fresh each time. */
export function DesignsModal({ onClose, onOpenDesign }: { onClose: () => void; onOpenDesign?: () => void }) {
  const { design: current, savedDesigns, recovery, saveError, deletedElsewhere, switchDesign, importDesign, startUnit } = useBoardStore()
  const [status, setStatus] = useState({ message: '', saves: false })
  const showStatus = (message: string, saves = true) => setStatus((last) => ({ message: repeatable(last.message, message), saves }))
  const [picking, setPicking] = useState(false)
  const [importError, setImportError] = useState<string | null>(null)
  const fileRef = useRef<HTMLInputElement>(null)
  const importRef = useRef<HTMLButtonElement>(null)
  const openStarted = () => {
    onClose()
    onOpenDesign?.()
  }

  async function importFile(event: ChangeEvent<HTMLInputElement>) {
    const input = event.currentTarget
    const file = input.files?.[0]
    if (!file) return
    // Cleared so choosing the same file again still reports a change.
    input.value = ''
    setImportError(null)
    showStatus('')

    let text: string
    try {
      text = await file.text()
    } catch {
      return setImportError(UNREADABLE_FILE)
    }
    const result = importDesign(text)
    if (result.ok) showStatus(`Imported ${result.design.name}.`)
    else setImportError(result.error)
  }

  return (
    <Modal open onClose={onClose} title="Designs" subtitle={recovery ? 'Temporary session: changes are not saved.' : 'Saved on this device.'}>
      <div className="designs">
        {saveError && <Alert variant="error" role="alert">{saveError}</Alert>}
        <p className="designs__status" role="status" aria-live="polite">{status.saves && saveError && !recovery ? '' : status.message}</p>

        <section className="designs__section">
          <h3>Saved designs</h3>
          {savedDesigns.length ? (
            <ul className="designs__list" aria-label="Saved designs">
              {savedDesigns.map((design) => (
                <DesignRow
                  key={design.id}
                  design={design}
                  isOpen={design.id === current.id}
                  onOpen={() => {
                    switchDesign(design.id)
                    onClose()
                    onOpenDesign?.()
                  }}
                  onStatus={showStatus}
                  onDeleted={() => importRef.current?.focus()}
                />
              ))}
            </ul>
          ) : (
            <p className="text-muted">No saved designs yet. Start a new one or import a design file.</p>
          )}
          <div className="designs__actions">
            <Button ref={importRef} variant="outline" onClick={() => fileRef.current?.click()}>
              <UploadSimple aria-hidden="true" />Import design (.p2p.json)
            </Button>
            <input
              ref={(input) => {
                fileRef.current = input
                return keepCancelInside(input)
              }}
              type="file"
              accept=".json,application/json"
              aria-label="Design file"
              hidden
              onChange={importFile}
            />
          </div>
          {importError && <Alert variant="error" role="alert">{importError}</Alert>}
        </section>

        <section className="designs__section">
          <h3>New design</h3>
          {/* A button, because the dialog's Tab trap does not count a disclosure summary as a control. */}
          <div className="designs__actions">
            <Button variant="outline" aria-expanded={picking} onClick={() => setPicking(!picking)}>
              <Plus aria-hidden="true" />New from example / blank
            </Button>
          </div>
          {picking && (
            savedDesigns.length === 0 && !deletedElsewhere
              ? <StarterPicker unit={startUnit} exampleUnit={startUnit} onStart={openStarted} />
              : <StarterPicker unit={current.unit} onStart={openStarted} />
          )}
        </section>
      </div>
    </Modal>
  )
}
