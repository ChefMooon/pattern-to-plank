import './showcase.css'
import { ModalDemo } from './modal-demo'
import { DropdownDemo } from './dropdown-demo'
import { Button } from '@/components/ui/button'
import { buttonClassName } from '@/components/ui/button-styles'
import { Alert } from '@/components/ui/alert'
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from '@/components/ui/card'
import { Disclosure } from '@/components/ui/disclosure'
import { FormDemo } from './form-demo'
import { StatusDemo } from './status-demo'

export function ShowcasePage() {
  return (
    <div className="showcase">
      <header className="showcase__intro">
        <p className="eyebrow">UI foundations</p>
        <h1>Component showcase</h1>
        <p className="lead">Native form controls and small composable building blocks, styled with the starter’s shared tokens.</p>
        <nav aria-label="Component sections" className="showcase__links">
          <a href="#form-controls">Form controls</a><a href="#cards-alerts">Cards and alerts</a><a href="#buttons">Buttons</a><a href="#dropdowns">Dropdown menus</a><a href="#disclosures">Disclosures</a><a href="#modals">Modals</a><a href="#status">Status and loading</a>
        </nav>
      </header>
      <FormDemo />
      <section id="cards-alerts" className="showcase__section" aria-labelledby="cards-alerts-title">
        <div className="showcase__section-heading"><h2 id="cards-alerts-title">Cards and alerts</h2><p>Compose card sections to fit your content hierarchy. Alerts are static unless given an explicit live role.</p></div>
        <div className="showcase__grid showcase__grid--alerts">
          <Card><CardHeader><CardTitle as="h3">A composed card</CardTitle><CardDescription>A short description can add context to a heading.</CardDescription></CardHeader><CardContent><p>Card content accepts ordinary semantic HTML and can be arranged to suit each screen.</p></CardContent><CardFooter><a className={buttonClassName({ variant: 'outline' })} href="#form-controls">View controls</a></CardFooter></Card>
          <div className="showcase-alerts" aria-label="Alert examples">
            <Alert variant="info"><strong>Information</strong><span> A useful note about this page.</span></Alert>
            <Alert variant="success"><strong>Success</strong><span> Your changes have been saved.</span></Alert>
            <Alert variant="warning"><strong>Warning</strong><span> Review this before continuing.</span></Alert>
            <Alert variant="error"><strong>Error</strong><span> Something needs your attention.</span></Alert>
          </div>
        </div>
      </section>
      <section id="buttons" className="showcase__section" aria-labelledby="buttons-title">
        <div className="showcase__section-heading"><h2 id="buttons-title">Buttons</h2><p>The shared Button keeps visual variants consistent while preserving native button behavior.</p></div>
        <div className="action-row"><Button>Default</Button><Button variant="secondary">Secondary</Button><Button variant="outline">Outline</Button><Button variant="ghost">Ghost</Button><Button variant="destructive">Destructive</Button><Button variant="link">Link style</Button><Button disabled>Disabled</Button><Button loading>Saving changes</Button></div>
      </section>
      <Button fullWidth variant="outline">Full-width button</Button>
      <DropdownDemo />
      <ModalDemo />
      <section id="disclosures" className="showcase__section" aria-labelledby="disclosures-title">
        <div className="showcase__section-heading"><h2 id="disclosures-title">Disclosures</h2><p>Native details and summary provide familiar keyboard and browser behavior.</p></div>
        <div className="showcase__grid showcase__grid--disclosure">
          <Disclosure summary="Closed by default">This content appears when the summary is opened. Press Enter or Space to toggle it.</Disclosure>
          <Disclosure summary="Open by default" open>This disclosure uses the native <code>open</code> attribute and can still be toggled.</Disclosure>
        </div>
      </section>
      <StatusDemo />
    </div>
  )
}
