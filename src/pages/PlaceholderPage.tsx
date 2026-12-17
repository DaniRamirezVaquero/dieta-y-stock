import { PageHeader } from '@/components/PageHeader'
import { Badge } from '@/components/ui/badge'
import { Card, CardDescription } from '@/components/ui/card'

type PlaceholderPageProps = {
  title: string
  description: string
}

export function PlaceholderPage({ title, description }: PlaceholderPageProps) {
  return (
    <>
      <PageHeader title={title} />
      <Card>
        <Badge className="self-start">Pronto</Badge>
        <CardDescription>{description}</CardDescription>
      </Card>
    </>
  )
}
