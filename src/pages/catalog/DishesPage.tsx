import { Plus } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import { useAuth } from '@/auth/useAuth'
import { useDataVersion } from '@/lib/useDataVersion'
import { BackLink } from '@/components/BackLink'
import { Field } from '@/components/Field'
import { DishesSkeleton } from '@/components/screenSkeletons'
import { PageHeader } from '@/components/PageHeader'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardDescription, CardTitle } from '@/components/ui/card'
import { fetchDishes, summarizeDish, type Dish } from '@/lib/dishes'
import { matchesQuery } from '@/lib/text'
import { ROUTES, dishPath } from '@/routes/paths'
import { PlanLoadError } from '@/pages/plan/PlanLoadError'

function DishRow({ dish }: { dish: Dish }) {
  return (
    <li>
      <Card className="p-0">
        <Link
          to={dishPath(dish.id)}
          className="flex flex-col gap-1 rounded-card p-3 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-solid focus-visible:outline-ring"
        >
          <span className="text-section">{dish.name}</span>
          {dish.batchFriendly && <Badge className="self-start">Tanda · {dish.fridgeDays} días en nevera</Badge>}
          <span className="text-label text-muted-foreground">{summarizeDish(dish)}</span>
        </Link>
      </Card>
    </li>
  )
}

export function DishesPage() {
  const auth = useAuth()
  const householdId = auth.status === 'signedIn' ? auth.membership?.householdId : undefined
  const [dishes, setDishes] = useState<Dish[] | null>(null)
  const [failed, setFailed] = useState(false)
  const [query, setQuery] = useState('')
  const version = useDataVersion()
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    if (!householdId) return
    let ignore = false
    fetchDishes(householdId).then(({ data }) => {
      if (ignore) return
      setFailed(data === null)
      if (data) setDishes(data)
    })
    return () => {
      ignore = true
    }
  }, [householdId, version, attempt])

  if (!householdId) return null

  const visible = (dishes ?? []).filter((dish) => matchesQuery(dish.name, query))

  return (
    <>
      <BackLink to={ROUTES.more} label="Más" />
      <PageHeader
        title="Platos"
        subtitle={dishes && dishes.length > 0 ? (dishes.length === 1 ? '1 plato' : `${dishes.length} platos`) : undefined}
        action={
          <Button asChild size="icon" variant="outline">
            <Link to={ROUTES.newDish} aria-label="Añadir plato">
              <Plus strokeWidth={1.9} aria-hidden />
            </Link>
          </Button>
        }
      />
      {!dishes && !failed && <DishesSkeleton />}
      {failed && (
        <PlanLoadError
          message="No hemos podido cargar los platos. Vuelve a intentarlo en un momento."
          onRetry={() => {
            setFailed(false)
            setAttempt((current) => current + 1)
          }}
        />
      )}
      {dishes && dishes.length === 0 && (
        <Card>
          <CardTitle>Aún no tienes platos</CardTitle>
          <CardDescription>Créalos aquí o se añadirán al importar la dieta.</CardDescription>
          <Button asChild>
            <Link to={ROUTES.newDish}>Nuevo plato</Link>
          </Button>
        </Card>
      )}
      {dishes && dishes.length > 0 && (
        <div className="flex flex-col gap-3">
          <Field
            label="Buscar"
            type="search"
            placeholder="Lentejas, crema…"
            autoComplete="off"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
          {visible.length === 0 ? (
            <p className="text-body text-muted-foreground">No hay platos con «{query.trim()}».</p>
          ) : (
            <ul className="flex flex-col gap-2">
              {visible.map((dish) => (
                <DishRow key={dish.id} dish={dish} />
              ))}
            </ul>
          )}
        </div>
      )}
    </>
  )
}
