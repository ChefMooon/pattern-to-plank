import { type ErrorComponentProps } from '@tanstack/react-router'
import { StatePanel } from '@/components/state-panel'
import { Button } from '@/components/ui/button'
import { ButtonLink } from '@/components/ui/button-link'

export function RouteError({ reset }: ErrorComponentProps) {
  return (
    <StatePanel
      title="Something went wrong"
      description="The page could not be displayed. You can try again or return to the home page."
    >
      <div className="action-row">
        <Button onClick={() => reset()}>Try again</Button>
        <ButtonLink variant="outline" to="/">Go home</ButtonLink>
      </div>
    </StatePanel>
  )
}

export function RouteNotFound() {
  return (
    <StatePanel
      eyebrow="404"
      title="Page not found"
      description="That address does not match a page in this site."
    >
      <div><ButtonLink to="/">Go home</ButtonLink></div>
    </StatePanel>
  )
}
