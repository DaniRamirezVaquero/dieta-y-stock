import { Pencil } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router'
import { useAuth } from '@/auth/useAuth'
import { BackLink } from '@/components/BackLink'
import { DishDetailSkeleton } from '@/components/screenSkeletons'
import { PageHeader } from '@/components/PageHeader'
import { ShownQuantityText } from '@/components/ShownQuantityText'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardTitle } from '@/components/ui/card'
import { dishRecipeLines, dishTotalServingText } from '@/lib/dishRecipe'
import { fetchDish, type Dish } from '@/lib/dishes'
import { ROUTES, editDishPath } from '@/routes/paths'
import { PlanLoadError } from '@/pages/plan/PlanLoadError'

const LOAD_ERROR = 'No hemos podido cargar el plato. Vuelve a intentarlo en un momento.'

// Ficha de lectura de un plato guardado (mejora 130): la receta base por persona, para cocinar fuera del
// flujo del día. No escala a ningún objetivo ni descuenta stock; eso pasa al añadirlo a una comida.
export function DishDetailPage() {
  const auth = useAuth()
  const householdId = auth.status === 'signedIn' ? auth.membership?.householdId : undefined
  const { dishId } = useParams<{ dishId: string }>()
  const [dish, setDish] = useState<Dish | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    if (!householdId || !dishId) return
    let ignore = false
    fetchDish(dishId).then((result) => {
      if (ignore) return
      if (result.error) setLoadError(LOAD_ERROR)
      else if (!result.data) setLoadError('Este plato ya no existe.')
      else setDish(result.data)
    })
    return () => {
      ignore = true
    }
  }, [householdId, dishId, attempt])

  if (!householdId) return null

  if (loadError) {
    return (
      <>
        <BackLink to={ROUTES.dishes} label="Platos" />
        <PlanLoadError
          message={loadError}
          onRetry={() => {
            setLoadError(null)
            setAttempt((current) => current + 1)
          }}
        />
      </>
    )
  }
  if (!dish) {
    return (
      <>
        <BackLink to={ROUTES.dishes} label="Platos" />
        <DishDetailSkeleton />
      </>
    )
  }

  const lines = dishRecipeLines(dish)
  const totalServing = dishTotalServingText(dish)
  const steps = dish.steps.map((step) => step.trim()).filter((step) => step !== '')

  return (
    <>
      <BackLink to={ROUTES.dishes} label="Platos" />
      <PageHeader
        title={dish.name}
        subtitle="Receta base por persona"
        action={
          <Button asChild variant="outline">
            <Link to={editDishPath(dish.id)}>
              <Pencil strokeWidth={1.9} aria-hidden />
              Editar plato
            </Link>
          </Button>
        }
      />
      <div className="flex flex-col gap-2">
        {dish.batchFriendly && <Badge className="self-start">Tanda · {dish.fridgeDays} días en nevera</Badge>}
        <Card>
          <CardTitle>Ingredientes</CardTitle>
          <p className="text-label font-normal text-muted-foreground">
            Cantidades tal como están guardadas, sin escalar a ningún objetivo.
            {totalServing && <> Ración total: {totalServing}.</>}
          </p>
          <ul className="flex flex-col gap-2.5">
            {lines.map((line) => (
              <li key={line.key} className="flex flex-col gap-1">
                <p className="flex items-baseline justify-between gap-2">
                  <span className="text-body">
                    {line.name}
                    {line.prep && <span className="text-muted-foreground"> · {line.prep}</span>}
                  </span>
                  <ShownQuantityText quantity={line.quantity} className="text-body font-[650] whitespace-nowrap tabular-nums" />
                </p>
                <p className="text-label font-normal text-muted-foreground">{line.detail}</p>
              </li>
            ))}
          </ul>
        </Card>
        {steps.length > 0 && (
          <Card>
            <CardTitle>Pasos</CardTitle>
            <ol className="flex list-decimal flex-col gap-1.5 pl-5 text-body">
              {steps.map((step, index) => (
                <li key={index}>{step}</li>
              ))}
            </ol>
          </Card>
        )}
      </div>
    </>
  )
}
