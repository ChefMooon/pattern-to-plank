// Notice shown while saved data on this device cannot be read, and the ways on from there.
import { DownloadSimple, Warning } from '@phosphor-icons/react'
import { useLayoutEffect, useRef, useState } from 'react'
import { Alert } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import type { LockedLibrary } from '@/domain/shared/storage'
import { useBoardStore } from './board-store'
import { downloadText } from './designs-modal'

// eslint-disable-next-line react-refresh/only-export-components
export const isUnavailable = (recovery: LockedLibrary | null) => recovery?.status === 'corrupt' && recovery.unavailable === true

/** Says why nothing is being saved, and offers the ways on from there. */
export function RecoveryNotice({ onStart }: {
  /** Absent once the temporary session has started. */
  onStart?: () => void
}) {
  const { recovery, resetStorage } = useBoardStore()
  const [confirming, setConfirming] = useState(false)
  const resetRef = useRef<HTMLButtonElement>(null)
  const cancelled = useRef(false)

  useLayoutEffect(() => {
    if (confirming || !cancelled.current) return
    cancelled.current = false
    resetRef.current?.focus()
  }, [confirming])

  if (!recovery) return null
  const { raw } = recovery
  const unavailable = isUnavailable(recovery)

  return (
    <div className="recovery">
      <Alert variant="warning">
        <p className="editor__alert-title"><Warning aria-hidden="true" weight="bold" />{!onStart ? 'Temporary session: changes are not saved' : unavailable ? 'Designs cannot be saved here' : 'Your saved data was not changed'}</p>
        {unavailable ? (
          <p>This browser is blocking storage or it is not working, so designs cannot be loaded or saved. Export any design you make here to keep it.</p>
        ) : (
          <p>
            {recovery.status === 'newer-version'
              ? 'Saved designs on this device were made by a newer version of Pattern to Plank. Update the app to open them.'
              : recovery.reason}
            {' '}The data on this device is preserved untouched. Export any design you make here to keep it.
          </p>
        )}
      </Alert>
      {confirming ? (
        <div className="action-row" role="group" aria-label="Delete the saved data on this device?">
          <p>Delete the saved data on this device? Download a backup first to keep a copy.</p>
          <Button
            variant="destructive"
            onClick={() => {
              setConfirming(false)
              resetStorage()
            }}
          >
            Confirm
          </Button>
          <Button
            autoFocus
            variant="outline"
            onClick={() => {
              cancelled.current = true
              setConfirming(false)
            }}
          >
            Cancel
          </Button>
        </div>
      ) : (
        <div className="action-row">
          {onStart && <Button onClick={onStart}>Start temporary session</Button>}
          {raw && (
            <Button variant="outline" onClick={() => downloadText('pattern-to-plank-backup.json', raw)}>
              <DownloadSimple aria-hidden="true" />Download backup
            </Button>
          )}
          {!unavailable && <Button ref={resetRef} variant="outline" onClick={() => setConfirming(true)}>Reset saved data</Button>}
        </div>
      )}
    </div>
  )
}
