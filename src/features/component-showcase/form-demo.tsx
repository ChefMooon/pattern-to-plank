import * as React from 'react'
import { Alert } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Checkbox, Radio } from '@/components/ui/choice'
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from '@/components/ui/card'
import { Field, FieldGroup } from '@/components/ui/field'
import { Input, Select, Textarea } from '@/components/ui/input'

export function FormDemo() {
  const [submitted, setSubmitted] = React.useState(false)
  const [nameError, setNameError] = React.useState('')
  const [emailError, setEmailError] = React.useState('')
  const handleSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const form = event.currentTarget
    setSubmitted(false)
    if (!form.checkValidity()) {
      const name = form.elements.namedItem('name') as HTMLInputElement | null
      const email = form.elements.namedItem('email') as HTMLInputElement | null
      setNameError(name?.validity.valueMissing ? 'Enter your name.' : '')
      setEmailError(email?.validity.valueMissing ? 'Enter your email address.' : email?.validity.typeMismatch ? 'Enter an email address in the correct format.' : '')
      form.querySelector<HTMLElement>(':invalid')?.focus()
      return
    }
    setNameError('')
    setEmailError('')
    setSubmitted(true)
  }
  const clearOnEdit = (event: React.ChangeEvent<HTMLFormElement>) => {
    setSubmitted(false)
    if (event.target instanceof HTMLInputElement && event.target.name === 'email') setEmailError('')
    if (event.target instanceof HTMLInputElement && event.target.name === 'name') setNameError('')
  }
  const reset = () => { setSubmitted(false); setNameError(''); setEmailError('') }

  return (
    <section id="form-controls" className="showcase__section" aria-labelledby="form-controls-title">
      <div className="showcase__section-heading"><h2 id="form-controls-title">Form controls</h2><p>Labels, instructions, errors, and validation stay connected to their native controls.</p></div>
      <div className="showcase__grid">
        <Card>
          <CardHeader><CardTitle as="h3">Control states</CardTitle><CardDescription>Typical defaults and states for a small form.</CardDescription></CardHeader>
          <CardContent>
            <form className="showcase-form" noValidate onSubmit={handleSubmit} onChange={clearOnEdit}>
              <Field label="Your name" required helpText="Use the name you’d like us to use." error={nameError || undefined}><Input name="name" autoComplete="name" placeholder="Alex Morgan" required /></Field>
              <Field label="Email address" required error={emailError || undefined}><Input type="email" name="email" autoComplete="email" placeholder="alex@example.com" required /></Field>
              <Field label="Topic"><Select defaultValue="general" name="topic"><option value="general">General question</option><option value="feedback">Product feedback</option><option value="support">Technical support</option></Select></Field>
              <Field label="Message" helpText="Textarea content can grow naturally as needed."><Textarea name="message" rows={3} placeholder="What would you like to share?" /></Field>
              <FieldGroup legend="Preferred contact method" className="showcase-choice-group"><label className="choice-row"><Radio name="contact" value="email" defaultChecked /> <span>Email</span></label><label className="choice-row"><Radio name="contact" value="phone" /> <span>Phone</span></label></FieldGroup>
              <label className="choice-row"><Checkbox name="updates" /> <span>Send me occasional updates</span></label>
              <div className="action-row"><Button type="submit">Check form</Button><Button type="reset" variant="outline" onClick={reset}>Reset</Button></div>
              <p className="text-muted">This interactive example validates in your browser. It does not send or store your information.</p>
              {submitted && <Alert variant="success" role="status">Form is valid. This example keeps your information in this page and sends nothing.</Alert>}
            </form>
          </CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle as="h3">Standalone examples</CardTitle><CardDescription>Controls also accept all native HTML attributes.</CardDescription></CardHeader>
          <CardContent className="showcase-form">
            <Field label="Disabled input"><Input value="This field is disabled" disabled readOnly /></Field>
            <Field label="Disabled selection"><Select defaultValue="ready" disabled><option value="ready">Ready</option></Select></Field>
            <Field label="Optional comments"><Textarea rows={3} placeholder="This field is optional" /></Field>
            <FieldGroup legend="Choose one"><label className="choice-row"><Radio name="sample" value="one" defaultChecked /><span>Option one</span></label><label className="choice-row"><Radio name="sample" value="two" /><span>Option two</span></label></FieldGroup>
          </CardContent>
          <CardFooter><span className="text-muted">Keyboard focus is visible on each control.</span></CardFooter>
        </Card>
      </div>
    </section>
  )
}
