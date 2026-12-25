import { Badge } from '@/components/ui/badge'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Separator } from '@/components/ui/separator'
import { Skeleton } from '@/components/ui/skeleton'
import { Spinner } from '@/components/ui/spinner'

export function StatusDemo() {
  return (
    <section id="status" className="showcase__section" aria-labelledby="status-title">
      <div className="showcase__section-heading">
        <h2 id="status-title">Status and loading</h2>
        <p>Static examples of status labels, loading indicators, and dividers.</p>
      </div>
      <div className="showcase__grid">
        <Card>
          <CardHeader><CardTitle as="h3">Badges</CardTitle></CardHeader>
          <CardContent>
            <div className="action-row">
              <Badge>Draft</Badge><Badge variant="info">New</Badge><Badge variant="success">Published</Badge>
              <Badge variant="warning">Review needed</Badge><Badge variant="error">Failed</Badge>
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle as="h3">Spinner</CardTitle></CardHeader>
          <CardContent className="showcase-status__stack">
            <Spinner label="Loading example" />
            <div role="status" className="action-row"><Spinner aria-hidden="true" /> <span>Saving draft</span></div>
          </CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle as="h3">Skeleton</CardTitle></CardHeader>
          <CardContent className="showcase-status__skeletons">
            <Skeleton className="showcase-skeleton__line" />
            <Skeleton className="showcase-skeleton__line showcase-skeleton__line--short" />
            <Skeleton className="showcase-skeleton__block" />
          </CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle as="h3">Separator</CardTitle></CardHeader>
          <CardContent className="showcase-status__stack">
            <p>First paragraph</p>
            <Separator />
            <p>Second paragraph</p>
            <div className="action-row"><span>Draft</span><Separator orientation="vertical" /><span>Updated</span></div>
          </CardContent>
        </Card>
      </div>
    </section>
  )
}
