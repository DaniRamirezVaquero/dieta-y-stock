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
import { shoppingNeedsFor } from '@/lib/shoppingAssemble'
import type { ListScope } from '@/lib/shoppingRange'
import { storeLines, storeMoves, splitStoreLines, type StoreLine } from '@/lib/shoppingStore'
import { loadShoppingStatic, loadShoppingStock, type ShoppingStatic, type ShoppingStock } from '@/lib/shoppingWeek'
import { shoppingPath } from '@/routes/paths'
import { GramsField } from '../stock/GramsField'
import { PacksFold } from '../stock/PacksFold'
import { PlanLoadError } from '../plan/PlanLoadError'
import { saveStoreLine } from './storeSave'
import { useStorePacks } from './useStorePacks'
import { formatNumber } from '@/lib/nutrition'
import { spareGrams } from '@/lib/packDraft'

const LOCATION_OPTIONS = options(LOCATION_LABEL)
const NO_TOTAL = 'Pon lo que has comprado.'

const PLACE_TEXT: Record<StorageLocation, string> = { fridge: 'en la nevera', pantry: 'en la despensa', freezer: 'en el congelador' }
const LIST_FORMAT = new Intl.ListFormat('es')

// La cifra de la tarjeta es solo lo de hoy; esto dice cuánto había ya y dónde (issue 307).
function atHomeText(line: StoreLine): string {
  const had = line.atHome.map(
    ({ location, grams }) => `${purchaseAmountText({ grams, units: null, unitName: null })} ${PLACE_TEXT[location]}`,
  )
  return `Ya había ${LIST_FORMAT.format(had)}`
}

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
  // «Ya en su sitio» plegado: es para consultar o cambiar algo a mano.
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
    const needs = shoppingNeedsFor(statics, stock, todayISO())
    const foods = new Map(statics.data.foods.map((food) => [food.id, food]))
    return storeLines({ purchases: stock.purchases, foods, needs, stock: stock.stock, today: todayISO() })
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
  const { pending, placed } = splitStoreLines(lines)
  const clearError = (itemId: string) => setErrors(({ [itemId]: _gone, ...rest }) => rest)
  const renderLine = (line: StoreLine) => {
    const linePacks = packs.packsOf(line)
    return (
      <li key={line.itemId} className="flex flex-col gap-2 rounded-card bg-card p-3 shadow-recipiente dark:ring-1 dark:ring-border">
        {linePacks ? (
          <GramsField
            big
            value={linePacks.view.total}
            label={`Comprado: ${line.name}, gramos`}
            what="comprado"
            hint={spareGrams(linePacks.view.drafts, linePacks.view.total) > 0 ? 'Cambia el sobrante' : 'Lo que añadas será sobrante'}
            canRaise
            // Con el recorte a la vista ya está «Deshacer».
            back={linePacks.view.total !== line.grams && linePacks.view.note?.kind !== 'trim' ? line.grams : null}
            onCommit={(grams) => {
              linePacks.setTotal(grams)
              clearError(line.itemId)
            }}
          >
            <div className="flex min-w-0 flex-1 flex-col">
              <span className="text-body font-[650] break-words">{line.name}</span>
              <span className="text-label font-normal tabular-nums text-muted-foreground">
                {linePacks.view.total === line.grams ? 'Comprado hoy' : `En Compra eran ${formatNumber(line.grams, 2)} g`}
              </span>
            </div>
          </GramsField>
        ) : (
          <div className="flex items-baseline justify-between gap-2">
            <span className="text-body font-[650]">{line.name}</span>
            <span className="text-body font-[650] tabular-nums text-muted-foreground">
              {purchaseAmountText({ grams: line.grams, units: null, unitName: null })}
            </span>
          </div>
        )}
        {linePacks && errors[line.itemId] === NO_TOTAL && (
          <p role="alert" className="text-label text-destructive">
            {NO_TOTAL}
          </p>
        )}
        {line.atHome.length > 0 && <p className="-mt-1 text-label text-muted-foreground">{atHomeText(line)}</p>}
        <Segmented
          label={`Dónde guardar ${line.name}`}
          options={LOCATION_OPTIONS}
          value={chosen.get(line.itemId) ?? line.proposed}
          onChange={(location) => {
            setChosen((now) => new Map(now).set(line.itemId, location))
            packs.discard(line.itemId)
            clearError(line.itemId)
          }}
        />
        {linePacks && (
          <PacksFold
            view={linePacks.view}
            numbers={linePacks.numbers}
            actions={linePacks.actions}
          />
        )}
        {errors[line.itemId] && errors[line.itemId] !== NO_TOTAL && (
          <p role="alert" className="text-label text-destructive">
            {errors[line.itemId]}
          </p>
        )}
      </li>
    )
  }

  async function save() {
    if (!householdId || saving) return
    const empty = toSave.filter((line) => packs.saveOf(line)?.grams === 0)
    if (empty.length > 0) {
      setErrors(Object.fromEntries(empty.map((line) => [line.itemId, NO_TOTAL])))
      return
    }
    setSaving(true)
    const failures: Record<string, string> = {}
    // En serie: cada traslado es una llamada a la base y así los fallos se ven uno a uno en su línea. Los números de
    // los paquetes los da la base por orden, el mismo en que se han repartido en pantalla.
    for (const line of toSave) {
      const error = await saveStoreLine(householdId, line, chosen.get(line.itemId) ?? line.proposed, packs.saveOf(line))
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
          {pending.length > 0 ? (
            <ul className="flex flex-col gap-3">{pending.map(renderLine)}</ul>
          ) : (
            <Card>
              <CardTitle>Todo está en su sitio</CardTitle>
              <CardDescription>No queda nada por colocar de lo que has comprado hoy.</CardDescription>
            </Card>
          )}
          {placed.length > 0 && (
            <FoldSection
              id="usual"
              title={`${placed.length} ${placed.length === 1 ? 'cosa' : 'cosas'} ya en su sitio`}
              open={usualOpen}
              onToggle={() => setUsualOpen((now) => !now)}
            >
              <ul className="flex flex-col gap-3 pt-1">{placed.map(renderLine)}</ul>
            </FoldSection>
          )}
          <Button
            type="button"
            className="w-full"
            disabled={saving}
            // En iOS el botón no quita el foco: así lo escrito en un peso se aplica antes de guardar.
            onPointerDown={() => (document.activeElement as HTMLElement | null)?.blur()}
            onClick={() => void save()}
          >
            {moves.length === 0 && !hasPacks ? 'Listo' : 'Guardar en su sitio'}
          </Button>
        </div>
      )}
    </>
  )
}
