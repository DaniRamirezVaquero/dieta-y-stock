import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router'
import { useAuth } from '@/auth/useAuth'
import { BackLink } from '@/components/BackLink'
import { StoreShoppingSkeleton } from '@/components/screenSkeletons'
import { PageHeader } from '@/components/PageHeader'
import { Segmented } from '@/components/Segmented'
import { Button } from '@/components/ui/button'
import { Card, CardDescription, CardTitle } from '@/components/ui/card'
import { FoldSection } from '@/components/FoldSection'
import { LOCATION_LABEL, options, type StorageLocation } from '@/lib/catalogLabels'
import { isValidISODate, isoWeekday, mondayOf, todayISO } from '@/lib/dates'
import { purchaseAmountText } from '@/lib/purchaseRounding'
import { computeNeeds } from '@/lib/shoppingNeeds'
import type { ListScope } from '@/lib/shoppingRange'
import { storeLines, storeMoves, splitStoreLines, type StoreLine } from '@/lib/shoppingStore'
import { loadShoppingStatic, loadShoppingStock, type ShoppingStatic, type ShoppingStock } from '@/lib/shoppingWeek'
import { preparedByDish } from '@/lib/stockView'
import { shoppingPath } from '@/routes/paths'
import { PacksFold } from '../stock/PacksFold'
import { PlanLoadError } from '../plan/PlanLoadError'
import { saveStoreLine } from './storeSave'
import { useStorePacks } from './useStorePacks'

const LOCATION_OPTIONS = options(LOCATION_LABEL)
const CHECK_PACKS = 'Revisa los pesos de los paquetes.'

// Mismos parámetros que la lista: ?semana= (un lunes) y ?alcance=semana.
function mondayFromParam(param: string | null): string {
  return param && isValidISODate(param) && isoWeekday(param) === 1 ? param : mondayOf(todayISO())
}
const scopeFromParam = (param: string | null): ListScope => (param === 'semana' ? 'week' : 'diet')

// «Dónde guardar» (fase 19): lo comprado hoy para esta lista y la ubicación que le toca según cuándo se usa.
// «Comprado» ya metió el envase en el stock, así que aquí solo se traslada; salir sin guardar no pierde nada.
export function StoreShoppingPage() {
  const auth = useAuth()
  const householdId = auth.status === 'signedIn' ? (auth.membership?.householdId ?? null) : null
  const [params] = useSearchParams()
  const navigate = useNavigate()
  const monday = mondayFromParam(params.get('semana'))
  const scope = scopeFromParam(params.get('alcance'))
  const today = todayISO()

  const [statics, setStatics] = useState<ShoppingStatic | null>(null)
  const [stock, setStock] = useState<(ShoppingStock & { monday: string; scope: ListScope }) | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [reloads, setReloads] = useState(0)
  // Lo que la persona ha elegido a mano; el resto lleva la propuesta.
  const [chosen, setChosen] = useState<ReadonlyMap<string, StorageLocation>>(new Map())
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [saving, setSaving] = useState(false)
  // «En su sitio habitual» plegado: es para consultar o cambiar algo a mano.
  const [usualOpen, setUsualOpen] = useState(false)
  const loadRef = useRef(0)

  useEffect(() => {
    if (!householdId) return
    let ignore = false
    const load = ++loadRef.current
    void (async () => {
      const loadedStatic = await loadShoppingStatic(householdId, monday, todayISO(), scope)
      if (ignore) return
      if (!loadedStatic.data) {
        setLoadError(loadedStatic.error?.message ?? null)
        return
      }
      const loadedStock = await loadShoppingStock(householdId, loadedStatic.data.range.mondays)
      if (ignore || load !== loadRef.current) return
      setStatics(loadedStatic.data)
      setLoadError(loadedStock.error?.message ?? null)
      if (loadedStock.data) setStock({ ...loadedStock.data, monday, scope })
    })()
    return () => {
      ignore = true
    }
  }, [householdId, monday, scope, reloads])

  const reload = useCallback(() => {
    setLoadError(null)
    setReloads((count) => count + 1)
  }, [])

  const ready = statics?.monday === monday && statics.scope === scope && stock?.monday === monday && stock.scope === scope
  const lines = useMemo(() => {
    if (!ready || !statics || !stock) return null
    const needs = computeNeeds({
      days: statics.views,
      batches: statics.data.plan.batches,
      prepared: preparedByDish(stock.stock),
      today: todayISO(),
    })
    const foods = new Map(statics.data.foods.map((food) => [food.id, food]))
    return storeLines({ purchases: stock.purchases, foods, needs, today: todayISO() })
  }, [ready, statics, stock])

  const packs = useStorePacks({
    householdId,
    today,
    lines,
    chosen,
    foods: statics?.data.foods,
    dishes: statics?.data.dishes,
    stock: stock?.stock,
  })

  if (!householdId) return null
  const backPath = shoppingPath(monday, scope)
  const header = (
    <>
      <BackLink to={backPath} label="Compra" />
      <PageHeader title="Dónde guardar" subtitle="Lo que has comprado hoy" />
    </>
  )
  if (!lines) {
    return (
      <>
        {header}
        {loadError ? <PlanLoadError message={loadError} onRetry={reload} /> : <StoreShoppingSkeleton />}
      </>
    )
  }

  const moves = storeMoves(lines, chosen)
  const hasPacks = lines.some((line) => packs.packsOf(line))
  const moved = new Set(moves.map((move) => move.itemId))
  const toSave = lines.filter((line) => moved.has(line.itemId) || packs.packsOf(line))
  const { exceptions, usual } = splitStoreLines(lines)
  const renderLine = (line: StoreLine) => {
    const linePacks = packs.packsOf(line)
    return (
      <li key={line.itemId} className="flex flex-col gap-2 rounded-card bg-card p-3 shadow-recipiente dark:ring-1 dark:ring-border">
        <div className="flex items-baseline justify-between gap-2">
          <span className="text-body font-[650]">{line.name}</span>
          <span className="text-body font-[650] tabular-nums text-muted-foreground">
            {purchaseAmountText({ grams: line.grams, units: null, unitName: null })}
          </span>
        </div>
        <Segmented
          label={`Dónde guardar ${line.name}`}
          options={LOCATION_OPTIONS}
          value={chosen.get(line.itemId) ?? line.proposed}
          onChange={(location) => {
            setChosen((now) => new Map(now).set(line.itemId, location))
            setErrors(({ [line.itemId]: _gone, ...rest }) => rest)
          }}
        />
        {linePacks && (
          <PacksFold
            drafts={linePacks.drafts}
            numbers={linePacks.numbers}
            bought={line.grams}
            reveal={linePacks.reveal}
            onChange={(next) => packs.setDrafts(line.itemId, next)}
          />
        )}
        {errors[line.itemId] && (
          <p role="alert" className="text-label text-destructive">
            {errors[line.itemId]}
          </p>
        )}
      </li>
    )
  }

  async function save() {
    if (!householdId || saving) return
    const invalid = packs.revealInvalid()
    if (invalid.length > 0) {
      setErrors(Object.fromEntries(invalid.map((id) => [id, CHECK_PACKS])))
      return
    }
    setSaving(true)
    const failures: Record<string, string> = {}
    // En serie: cada traslado es una llamada a la base y así los fallos se ven uno a uno en su línea. Los números de
    // los paquetes los da la base por orden, el mismo en que se han repartido en pantalla.
    for (const line of toSave) {
      const error = await saveStoreLine(householdId, line, chosen.get(line.itemId) ?? line.proposed, packs.inputsFor(line))
      if (error) failures[line.itemId] = error
    }
    setErrors(failures)
    if (Object.keys(failures).length === 0) {
      navigate(backPath, { state: { stored: true } })
      return
    }
    // Lo que sí se movió ya está en su sitio: se recarga para que no se vuelva a intentar.
    reload()
    setSaving(false)
  }

  return (
    <>
      {header}
      {loadError && <PlanLoadError message={loadError} onRetry={reload} />}
      {lines.length === 0 ? (
        <Card>
          <CardTitle>No hay nada que guardar</CardTitle>
          <CardDescription>Marca lo que compres en la lista y vuelve aquí.</CardDescription>
          <Button asChild variant="outline">
            <Link to={backPath}>Volver a la compra</Link>
          </Button>
        </Card>
      ) : (
        <div className="flex flex-col gap-3">
          {exceptions.length > 0 ? (
            <ul className="flex flex-col gap-3">{exceptions.map(renderLine)}</ul>
          ) : (
            <Card>
              <CardTitle>Todo se guarda como siempre</CardTitle>
              <CardDescription>Nada de lo que has comprado hoy va a un sitio distinto del habitual.</CardDescription>
            </Card>
          )}
          {usual.length > 0 && (
            <FoldSection
              id="usual"
              title={`${usual.length} ${usual.length === 1 ? 'cosa' : 'cosas'} en su sitio habitual`}
              open={usualOpen}
              onToggle={() => setUsualOpen((now) => !now)}
            >
              <ul className="flex flex-col gap-3 pt-1">{usual.map(renderLine)}</ul>
            </FoldSection>
          )}
          <Button type="button" className="w-full" disabled={saving} onClick={() => void save()}>
            {moves.length === 0 && !hasPacks ? 'Listo' : 'Guardar en su sitio'}
          </Button>
        </div>
      )}
    </>
  )
}
