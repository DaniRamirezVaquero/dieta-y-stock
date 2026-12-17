import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'

type PlanLoadErrorProps = { message: string; onRetry: () => void }

export function PlanLoadError({ message, onRetry }: PlanLoadErrorProps) {
  return (
    <Card>
      <p role="alert" className="text-body text-destructive">
        {message}
      </p>
      <Button type="button" variant="outline" onClick={onRetry}>
        Reintentar
      </Button>
    </Card>
  )
}
