import { Plus } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router'
import { useAuth } from '@/auth/useAuth'
import { useDataVersion } from '@/lib/useDataVersion'
import { BackLink } from '@/components/BackLink'
import { Field } from '@/components/Field'
import { FoodsSkeleton } from '@/components/screenSkeletons'
import { PageHeader } from '@/components/PageHeader'
import { Segmented } from '@/components/Segmented'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardDescription, CardTitle } from '@/components/ui/card'
import { CATEGORY_LABEL, CATEGORY_ORDER, STORE_LABEL, options, type FoodCategory } from '@/lib/catalogLabels'
import { oneOf, usePersistedState } from '@/lib/usePersistedState'
import { fetchFoods, loadStarterCatalog, type Food } from '@/lib/foods'
import { formatNumber } from '@/lib/nutrition'
import { cn } from '@/lib/utils'
import { matchesQuery } from '@/lib/text'
import { ROUTES, foodPath } from '@/routes/paths'
import { FoodNoticeBar } from './FoodNoticeBar'
import { foodNoticeFromState, type FoodNotice } from './foodNotice'
import { PlanLoadError } from '@/pages/plan/PlanLoadError'

type CategoryFilter = 'all' | FoodCategory

const FILTER_OPTIONS = [{ value: 'all' as const, label: 'Todos' }, ...options(CATEGORY_LABEL)]

const countLabel = (count: number) => (count === 1 ? '1 alimento' : `${count} alimentos`)

function macrosLine(food: Food): string {
  const { kcal, protein, carbs, fat } = food
  return `${formatNumber(kcal)} kcal · P ${formatNumber(protein)} · H ${formatNumber(carbs)} · G ${formatNumber(fat)}`
}

const HIGHLIGHT_MS = 3000

function FoodRow({ food, highlighted }: { food: Food; highlighted: boolean }) {
  const ref = useRef<HTMLLIElement>(null)
  useEffect(() => {
    if (!highlighted) return
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    ref.current?.scrollIntoView?.({ block: 'center', behavior: reduce ? 'auto' : 'smooth' })
  }, [highlighted])
  return (
    <li ref={ref}>
      <Card
        className={cn(
          'p-0 transition-shadow duration-300 motion-reduce:transition-none',
          highlighted && 'ring-2 ring-ring shadow-elegido',
        )}
      >
        <Link
          to={foodPath(food.id)}
          className="flex flex-col gap-1 rounded-card p-3 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-solid focus-visible:outline-ring"
        >
          <span className="text-section">{food.name}</span>
          <span className="text-label text-muted-foreground tabular-nums">{macrosLine(food)}</span>
          <span className="flex flex-wrap gap-1.5">
            <Badge>{STORE_LABEL[food.store]}</Badge>
            {food.isStaple && <Badge>Básico</Badge>}
            {food.keeping === 'weekly' && <Badge>En su semana</Badge>}
            {food.keeping === 'keeps' && <Badge>No se congela</Badge>}
          </span>
        </Link>
      </Card>
    </li>
  )
}

function EmptyCatalog({ onLoad, loading, error }: { onLoad: () => void; loading: boolean; error: string | null }) {
  return (
    <Card>
      <CardTitle>Aún no tienes alimentos</CardTitle>
      <CardDescription>Carga los de tu dieta y ajústalos después.</CardDescription>
      {error && (
        <p role="alert" className="text-body text-destructive">
          {error}
        </p>
      )}
      <Button type="button" disabled={loading} onClick={onLoad}>
        {loading ? 'Cargando…' : 'Cargar alimentos y platos'}
      </Button>
    </Card>
  )
}

export function FoodsPage() {
  const auth = useAuth()
  const householdId = auth.status === 'signedIn' ? auth.membership?.householdId : undefined
  const [foods, setFoods] = useState<Food[] | null>(null)
  const [failed, setFailed] = useState(false)
  const [query, setQuery] = useState('')
  // El filtro de tipo se recuerda al volver; la búsqueda no (una lista «vacía» sin motivo aparente).
  const [category, setCategory] = usePersistedState<CategoryFilter>('catalog:foodsCategory', 'all', {
    parse: oneOf<CategoryFilter>(['all', ...CATEGORY_ORDER]),
  })
  const [loading, setLoading] = useState(false)
  const [loadError, setLoadError] = useState<string | null>(null)
  const version = useDataVersion()
  const [reload, setReload] = useState(0)
  const location = useLocation()
  const navigate = useNavigate()
  const [notice, setNotice] = useState<FoodNotice | null>(() => foodNoticeFromState(location.state))
  const [highlightId, setHighlightId] = useState<string | null>(
    () => {
      const first = foodNoticeFromState(location.state)
      return first && first.kind !== 'deleted' ? first.id : null
    },
  )

  // El aviso se queda en el estado del componente; la navegación se limpia para que recargar no lo repita.
  useEffect(() => {
    if (location.state === null || foodNoticeFromState(location.state) === null) return
    navigate(location.pathname, { replace: true, state: null })
  }, [location.state, location.pathname, navigate])

  useEffect(() => {
    if (!highlightId || !foods) return
    const timer = setTimeout(() => setHighlightId(null), HIGHLIGHT_MS)
    return () => clearTimeout(timer)
  }, [highlightId, foods])

  useEffect(() => {
    if (!householdId) return
    let ignore = false
    fetchFoods(householdId).then(({ data }) => {
      if (ignore) return
      setFailed(data === null)
      if (data) setFoods(data)
    })
    return () => {
      ignore = true
    }
  }, [householdId, reload, version])

  async function handleLoadStarter() {
    if (!householdId) return
    setLoading(true)
    const { error } = await loadStarterCatalog(householdId)
    setLoading(false)
    if (error) {
      setLoadError(error.message)
      return
    }
    setLoadError(null)
    setReload((count) => count + 1)
  }

  if (!householdId) return null

  const visible = (foods ?? []).filter(
    (food) => (category === 'all' || food.category === category) && matchesQuery(food.name, query),
  )
  // Sin búsqueda, lo que vacía la lista es el filtro de tipo.
  const noResults =
    query.trim() !== '' || category === 'all'
      ? `No hay alimentos con «${query.trim()}».`
      : `No hay alimentos de tipo ${CATEGORY_LABEL[category].toLowerCase()}.`

  return (
    <>
      <BackLink to={ROUTES.more} label="Más" />
      <PageHeader
        title="Alimentos"
        subtitle={foods && foods.length > 0 ? countLabel(foods.length) : undefined}
        action={
          <Button asChild size="icon" variant="outline">
            <Link to={ROUTES.newFood} aria-label="Añadir alimento">
              <Plus strokeWidth={1.9} aria-hidden />
            </Link>
          </Button>
        }
      />
      {!foods && !failed && <FoodsSkeleton />}
      {failed && (
        <PlanLoadError message="No hemos podido cargar los alimentos. Vuelve a intentarlo en un momento." onRetry={() => {
          setFailed(false)
          setReload((count) => count + 1)
        }} />
      )}
      {foods && foods.length === 0 && (
        <EmptyCatalog onLoad={() => void handleLoadStarter()} loading={loading} error={loadError} />
      )}
      {foods && foods.length > 0 && (
        <div className="flex flex-col gap-3">
          {/* Buscador y filtro fijos: la lista es larga y se usan a mitad de scroll. */}
          <div className="sticky top-0 z-10 -mx-4 flex flex-col gap-3 bg-background px-4 pt-2 pb-1">
            <Field
              label="Buscar"
              type="search"
              placeholder="Pechuga, tomate…"
              autoComplete="off"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
            />
            <Segmented label="Tipo" options={FILTER_OPTIONS} value={category} onChange={setCategory} />
          </div>
          {visible.length === 0 ? (
            <p className="text-body text-muted-foreground">{noResults}</p>
          ) : (
            <ul className="flex flex-col gap-2">
              {visible.map((food) => (
                <FoodRow key={food.id} food={food} highlighted={food.id === highlightId} />
              ))}
            </ul>
          )}
        </div>
      )}
      {/* Al final y pegado sobre la barra inferior: tras guardar, la lista baja hasta la fila y el aviso sigue a la vista. */}
      <FoodNoticeBar notice={notice} onDismiss={() => setNotice(null)} />
    </>
  )
}
