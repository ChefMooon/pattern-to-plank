import { useEffect, useId, useLayoutEffect, useRef, useState, type RefObject } from 'react'
import { Input } from '@/components/ui/input'

type EditingState = {
  designId: string
  designName: string
  draft: string
  error: string | null
}

export type RenameTitleController = ReturnType<typeof useRenameTitle>

// eslint-disable-next-line react-refresh/only-export-components
export function useRenameTitle(
  designId: string,
  designName: string,
  renameDesign: (id: string, name: string) => void,
  buttonRef: RefObject<HTMLButtonElement | null>,
) {
  const [editing, setEditing] = useState<EditingState | null>(null)
  const restoreFocusRef = useRef(false)
  const handledRef = useRef(false)
  const errorId = useId()

  const stale = editing !== null && (editing.designId !== designId || editing.designName !== designName)
  if (stale) {
    setEditing(null)
  }
  const isEditing = editing !== null && !stale
  const wasEditingRef = useRef(false)

  useLayoutEffect(() => {
    if (wasEditingRef.current && !isEditing && restoreFocusRef.current) {
      restoreFocusRef.current = false
      buttonRef.current?.focus()
    } else if (!isEditing) {
      restoreFocusRef.current = false
    }
    wasEditingRef.current = isEditing
  }, [isEditing, buttonRef])

  function start() {
    handledRef.current = false
    restoreFocusRef.current = false
    setEditing({ designId, designName, draft: designName, error: null })
  }

  function setDraft(value: string) {
    setEditing((current) => (current ? { ...current, draft: value, error: null } : null))
  }

  function commit(restoreFocus: boolean, showErrorOnBlank: boolean) {
    if (!isEditing || !editing) return
    const trimmed = editing.draft.trim()
    if (!trimmed) {
      if (showErrorOnBlank) {
        setEditing({ ...editing, error: 'Enter a name for this design.' })
        return
      }
      handledRef.current = true
      restoreFocusRef.current = restoreFocus
      setEditing(null)
      return
    }
    handledRef.current = true
    restoreFocusRef.current = restoreFocus
    setEditing(null)
    if (trimmed !== designName) renameDesign(designId, trimmed)
  }

  function cancel() {
    if (!isEditing) return
    handledRef.current = true
    restoreFocusRef.current = true
    setEditing(null)
  }

  function onBlur() {
    if (handledRef.current) return
    commit(false, false)
  }

  return {
    isEditing,
    draft: isEditing ? editing.draft : '',
    error: isEditing ? editing.error : null,
    errorId,
    start,
    setDraft,
    commit,
    cancel,
    onBlur,
  }
}

export function RenameField({ rename }: { rename: RenameTitleController }) {
  const inputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (!rename.isEditing) return
    const input = inputRef.current
    if (!input) return
    input.focus()
    input.select()
  }, [rename.isEditing])

  if (!rename.isEditing) return null
  return (
    <div className="editor__rename">
      <Input
        ref={inputRef}
        aria-label="Board name"
        aria-invalid={rename.error ? true : undefined}
        aria-describedby={rename.error ? rename.errorId : undefined}
        className="editor__rename-input"
        value={rename.draft}
        onChange={(event) => rename.setDraft(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === 'Enter') {
            event.preventDefault()
            rename.commit(true, true)
          } else if (event.key === 'Escape') {
            event.preventDefault()
            event.stopPropagation()
            rename.cancel()
          }
        }}
        onBlur={rename.onBlur}
      />
      {rename.error && (
        <p id={rename.errorId} className="editor__rename-error" role="alert">
          {rename.error}
        </p>
      )}
    </div>
  )
}
