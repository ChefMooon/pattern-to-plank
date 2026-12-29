// The home page at `/`: continues the active design, lists recent designs, or starts a new one.
import { ArrowRight, FolderOpen, UploadSimple } from '@phosphor-icons/react'
import { useNavigate, useRouter } from '@tanstack/react-router'
import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type ChangeEvent } from 'react'
import { Alert } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { ButtonLink } from '@/components/ui/button-link'
import type { UnitSystem } from '@/domain/cutting-board/types'
import { useBoardStore } from './board-store'
import { BoardThumbnail } from './board-thumbnail'
import { DesignsModal, UNREADABLE_FILE, updatedText } from './designs-modal'
import { RecoveryNotice } from './recovery-notice'
import { boardSize, GRAIN_LABEL, StarterPicker } from './starter-picker'
import './editor.css'
import './home.css'

const UNITS: [UnitSystem, string][] = [['in', 'Units set to inches.'], ['mm', 'Units set to millimetres.']]
const MAX_RECENT = 3

function parseUpdatedTime(updatedAt: string): number {
  const time = new Date(updatedAt).getTime()
  return Number.isNaN(time) ? -Infinity : time
}

export function HomePage() {
  const router = useRouter()
  const navigate = useNavigate()
  const {
    design,
    savedDesigns,
    recovery,
    temporary,
    saveError,
    announcement,
    deletedElsewhere,
    startUnit,
    setStartUnit,
    switchDesign,
    importDesign,
    startTemporary,
    announce,
  } = useBoardStore()

  const [designsOpen, setDesignsOpen] = useState(false)
  const [importError, setImportError] = useState<string | null>(null)
  const fileRef = useRef<HTMLInputElement>(null)
  const headingRef = useRef<HTMLHeadingElement>(null)

  const designsHeadingId = useId()
  const continueHeadingId = useId()
  const recentHeadingId = useId()
  const startHeadingId = useId()
  const unitsLabelId = useId()

  const blocked = recovery !== null && !temporary
  const firstVisit = savedDesigns.length === 0 && !deletedElsewhere
  const continueDesign = useMemo(
    () => (blocked ? null : savedDesigns.find((item) => item.id === design.id) ?? null),
    [blocked, savedDesigns, design.id],
  )
  const recentDesigns = useMemo(() => {
    if (blocked) return []
    return savedDesigns
      .filter((item) => item.id !== continueDesign?.id)
      .toSorted((a, b) => parseUpdatedTime(b.updatedAt) - parseUpdatedTime(a.updatedAt))
      .slice(0, MAX_RECENT)
  }, [blocked, savedDesigns, continueDesign?.id])

  useEffect(() => {
    void router.preloadRoute({ to: '/design' })
  }, [router])

  // Closing the dialog after deleting the last design leaves focus on body because its opener is gone.
  const wasDesignsOpen = useRef(designsOpen)
  useEffect(() => {
    if (wasDesignsOpen.current && !designsOpen && document.activeElement === document.body) {
      headingRef.current?.focus()
    }
    wasDesignsOpen.current = designsOpen
  }, [designsOpen])

  // Resetting unreadable storage removes the recovery controls, so focus moves to the heading.
  const lastRecovery = useRef(recovery)
  useLayoutEffect(() => {
    if (lastRecovery.current !== recovery) {
      window.scrollTo({ top: 0, behavior: 'instant' })
      if (document.activeElement === document.body) headingRef.current?.focus({ preventScroll: true })
    }
    lastRecovery.current = recovery
  }, [recovery])

  const openDesigner = () => {
    void navigate({ to: '/design' })
  }

  function handleStartTemporary() {
    startTemporary()
    openDesigner()
  }

  async function importFile(event: ChangeEvent<HTMLInputElement>) {
    const input = event.currentTarget
    const file = input.files?.[0]
    if (!file) return
    // Cleared so choosing the same file again still reports a change.
    input.value = ''
    setImportError(null)

    let text: string
    try {
      text = await file.text()
    } catch {
      setImportError(UNREADABLE_FILE)
      announce(UNREADABLE_FILE)
      return
    }
    const result = importDesign(text)
    if (!result.ok) {
      setImportError(result.error)
      return
    }
    switchDesign(result.design.id)
    openDesigner()
  }

  const importButton = (
    <>
      <Button variant="outline" onClick={() => fileRef.current?.click()}>
        <UploadSimple aria-hidden="true" />Import design (.p2p.json)
      </Button>
      <input
        ref={fileRef}
        type="file"
        accept=".json,application/json"
        aria-label="Design file to import"
        hidden
        onChange={importFile}
      />
    </>
  )

  return (
    <div className="home">
      <p className="visually-hidden" role="status" aria-live="polite">{announcement}</p>
      <header className="home__header">
        <h1 ref={headingRef} tabIndex={-1}>Design a cutting board and print the shop plan</h1>
        <p className="lead">
          Arrange hardwood strips to scale and print a shop plan. Saved in this browser, no account.
        </p>
      </header>
      {saveError && <Alert variant="error" role="alert">{saveError}</Alert>}
      {recovery && <RecoveryNotice onStart={temporary ? undefined : handleStartTemporary} />}

      {!blocked && savedDesigns.length > 0 && (
        <section className="home__section" aria-labelledby={designsHeadingId}>
          <h2 id={designsHeadingId}>Your designs</h2>
          {continueDesign && (
            <div className="home__continue">
              <BoardThumbnail design={continueDesign} clamped />
              <div className="home__continue-body">
                <h3 id={continueHeadingId}>{continueDesign.name}</h3>
                <p className="home__continue-size mono">{boardSize(continueDesign)}</p>
              </div>
              <ButtonLink to="/design" aria-describedby={continueHeadingId} className="home__continue-action">
                Continue
              </ButtonLink>
            </div>
          )}
          {recentDesigns.length > 0 && (
            <>
              <h3 id={recentHeadingId} className="home__recent-heading">Recent designs</h3>
              <ul className="starter__list home__recent" aria-labelledby={recentHeadingId}>
                {recentDesigns.map((item) => (
                  <li key={item.id}>
                    <button
                      type="button"
                      className="starter__option"
                      onClick={() => {
                        switchDesign(item.id)
                        openDesigner()
                      }}
                    >
                      <BoardThumbnail design={item} clamped />
                      <span className="starter__body">
                        <span className="starter__name">{item.name}</span>
                        <span className="starter__facts">
                          <span className="mono">{boardSize(item)}</span>
                          <span>{GRAIN_LABEL[item.grain]}</span>
                          <span>Updated <time className="mono" dateTime={item.updatedAt}>{updatedText(item.updatedAt)}</time></span>
                        </span>
                      </span>
                      <ArrowRight className="starter__arrow" aria-hidden="true" />
                    </button>
                  </li>
                ))}
              </ul>
            </>
          )}
          <Button variant="outline" className="home__all-designs" onClick={() => setDesignsOpen(true)}>
            <FolderOpen aria-hidden="true" />All designs
          </Button>
        </section>
      )}

      {!blocked && (
        <section className="home__section" aria-labelledby={startHeadingId}>
          <div className="home__row">
            <h2 id={startHeadingId}>Start a new board</h2>
            <div className="home__units">
              <span id={unitsLabelId}>Units</span>
              <div className="editor__segment editor__segment--unit" role="group" aria-labelledby={unitsLabelId}>
                {UNITS.map(([value, message]) => (
                  <Button
                    key={value}
                    className="mono"
                    variant={startUnit === value ? 'default' : 'outline'}
                    aria-pressed={startUnit === value}
                    onClick={() => setStartUnit(value, message)}
                  >
                    {value}
                  </Button>
                ))}
              </div>
            </div>
          </div>
          <p className="text-muted">Pick an example board or start blank.</p>
          <StarterPicker unit={startUnit} exampleUnit={startUnit} onStart={openDesigner} actions={importButton} />
          {importError && <Alert variant="error">{importError}</Alert>}
        </section>
      )}

      {firstVisit && (
        <div>
          <ButtonLink to="/recipe" variant="outline">Preview sample recipe</ButtonLink>
        </div>
      )}

      {designsOpen && <DesignsModal onClose={() => setDesignsOpen(false)} onOpenDesign={openDesigner} />}
    </div>
  )
}
