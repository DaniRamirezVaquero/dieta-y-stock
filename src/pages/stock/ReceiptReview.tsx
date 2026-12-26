import { ChevronDown, TriangleAlert } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { SEARCH_SELECT_TRIGGER } from '@/components/SearchSelect'
import { Segmented } from '@/components/Segmented'
import { Button } from '@/components/ui/button'
import { formatDayLong, formatWeekRange } from '@/lib/dates'
import {
  createFood,
  pendingFoodId,
  quickFoodDraft,
  recoverPendingFood,
  toPendingFood,
  type Food,
  type PendingFood,
  type SaveFoodInput,
} from '@/lib/foods'
import type { FailureDetail } from '@/lib/result'
import { sentenceCase } from '@/lib/text'
import { QuickFoodForm } from '@/pages/catalog/QuickFoodForm'
import type { MercadonaProduct } from '@/lib/mercadonaFormat'
import { focusInvalid } from '@/lib/forms'
import type { ParsedReceipt } from '@/lib/receipt/parseReceipt'
import {
  defaultListWeek,
  defaultUnitGrams,
  importPayload,
  otherListWeek,
  type ImportPayload,
  type LineDecision,
  type MatchedLine,
} from '@/lib/receipt/receiptMatch'
import {
  chooseProduct,
  decisionOf,
  errorSummary,
  initialDraft,
  lineProblem,
  NOT_CHOSEN,
  productAfterFoodChange,
  receiptWarnings,
  type LineDraft,
  type LineProblem,
} from '@/lib/receipt/reviewDraft'
import { markedByLine, type MarkedPurchase } from '@/lib/receipt/markedPurchases'
import { ReceiptLineRow } from './ReceiptLineRow'

export type ReceiptSummary = { stocked: number; ignored: number; skipped: number }

type ReceiptReviewProps = {
  householdId: string
  receipt: ParsedReceipt
  matched: MatchedLine[]
  foods: Food[]
  // Productos de Mercadona propuestos por línea (clave = la de la línea) y aviso suave si no se pudieron cargar.
  suggestions: ReadonlyMap<string, MercadonaProduct[]>
  productsWarning: string | null
  // Lo ya marcado a mano en la lista: por defecto el ticket lo sustituye.
  marked: MarkedPurchase[]
  markedWarning: string | null
  saving: boolean
  // Error general del guardado (ticket repetido, sin conexión…); null si no lo hay.
  saveError: string | null
  onSave: (payload: ImportPayload, summary: ReceiptSummary) => void
  // Salida cuando el ticket ya estaba importado.
  alreadyImported: boolean
  // Con la semana de la lista elegida en la pantalla.
  onSeeList: (listWeek: string) => void
  // Un alimento recién creado desde una línea: el padre lo añade al catálogo sin volver a emparejar el ticket.
  onFoodCreated: (food: Food) => void
  // Avisa de si se está creando un alimento (la página oculta su cabecera mientras tanto).
  onCreatingChange?: (creating: boolean) => void
}

// A dónde va el foco tras un cambio: al alimento de una fila, o a lo que queda tras sacar una fila de la vista.
type FocusRequest = { kind: 'select'; key: string; center?: boolean } | { kind: 'next'; key: string; order: string[] }

function sectionOf(entry: MatchedLine, draft: LineDraft): 'new' | 'known' | 'ignored' {
  if (draft.action === 'ignore') return 'ignored'
  return entry.status === 'known' ? 'known' : 'new'
}

const rowOf = (form: HTMLFormElement, key: string) =>
  [...form.querySelectorAll<HTMLElement>('[data-line]')].find((row) => row.dataset.line === key)

export function ReceiptReview({ householdId, onFoodCreated, onCreatingChange, receipt, matched, foods, suggestions, productsWarning, marked, markedWarning, saving, saveError, onSave, alreadyImported, onSeeList }: ReceiptReviewProps) {
  const formRef = useRef<HTMLFormElement>(null)
  const focusRequest = useRef<FocusRequest | null>(null)
  const [drafts, setDrafts] = useState<Record<string, LineDraft>>(() => Object.fromEntries(matched.map((entry) => [entry.key, initialDraft(entry)])))
  // Productos elegidos con el buscador: el borrador solo guarda el id y la fila necesita la foto y el formato.
  const [chosenProducts, setChosenProducts] = useState<ReadonlyMap<string, MercadonaProduct>>(new Map())
  // Líneas en las que la persona dice que son dos compras distintas.
  const [separate, setSeparate] = useState<ReadonlySet<string>>(new Set())
  const [errors, setErrors] = useState<Record<string, LineProblem>>({})
  const [announcement, setAnnouncement] = useState('')
  const defaultWeek = defaultListWeek(receipt.purchasedOn)
  const [listWeek, setListWeek] = useState(defaultWeek)
  // Línea para la que se crea un alimento (sub-vista): lo hecho en las demás líneas sigue en `drafts`.
  const [creatingFor, setCreatingFor] = useState<string | null>(null)
  const [creating, setCreating] = useState(false)
  const [typedName, setTypedName] = useState('')
  const [createError, setCreateError] = useState<FailureDetail | null>(null)
  // Alimento ya guardado cuya lectura falló (ligado a su línea y a lo guardado): reintentar no lo vuelve a crear.
  const pendingFood = useRef<PendingFood | null>(null)
  const foodsById = useMemo(() => new Map(foods.map((food) => [food.id, food])), [foods])

  const weekOptions = [defaultWeek, otherListWeek(receipt.purchasedOn, defaultWeek)]
    .sort()
    .map((monday) => ({ value: monday, label: formatWeekRange(monday) }))

  // Lleva el foco donde se pidió una vez pintado el cambio: la fila abierta, la siguiente o el botón principal.
  useEffect(() => {
    const request = focusRequest.current
    const form = formRef.current
    if (!request || !form) return
    focusRequest.current = null
    if (request.kind === 'select') {
      const row = rowOf(form, request.key)
      if (request.center) row?.scrollIntoView({ block: 'center' })
      row?.querySelector<HTMLElement>(SEARCH_SELECT_TRIGGER)?.focus({ preventScroll: request.center })
      return
    }
    const nextKey = request.order[request.order.indexOf(request.key) + 1]
    const next = nextKey ? rowOf(form, nextKey)?.querySelector<HTMLElement>('button') : undefined
    ;(next ?? form.querySelector<HTMLElement>('[data-primary]'))?.focus()
  })

  function update(key: string, change: Partial<LineDraft>) {
    setDrafts((current) => ({ ...current, [key]: { ...current[key], ...change } }))
    setErrors(({ [key]: _cleared, ...rest }) => rest)
  }

  function chooseFood(entry: MatchedLine, foodId: string, created?: Food) {
    const previous = foodsById.get(drafts[entry.key].foodId)
    const chosen = created ?? foodsById.get(foodId)
    if (!chosen) return update(entry.key, { action: 'skip', foodId: NOT_CHOSEN })
    // Los gramos propuestos se cambian con el alimento solo si no se había escrito otra cosa.
    const typed = drafts[entry.key].gramsText
    const previousDefault = previous ? defaultUnitGrams(previous) : null
    const untouched = typed === '' || (previousDefault !== null && Number(typed) === previousDefault)
    const proposed = defaultUnitGrams(chosen)
    // Si el alimento ya tiene su producto, ese manda; si no, solo se conserva el que la persona eligió (así se aprenderá el vínculo).
    const productId = productAfterFoodChange(drafts[entry.key], chosen)
    update(entry.key, { action: 'stock', foodId, productId, household: chosen.household === true, gramsText: untouched ? (proposed === null ? '' : String(proposed)) : typed })
  }

  function openCreate(key: string | null) {
    setCreateError(null)
    setCreatingFor(key)
    onCreatingChange?.(key !== null)
  }

  // Al abrir la sub-vista para otra línea no queda nada pendiente de la anterior.
  function startCreate(key: string, name: string) {
    setTypedName(name)
    pendingFood.current = null
    openCreate(key)
  }

  // Al cancelar con un alimento ya guardado (falló la lectura), se intenta traerlo al catálogo para no perderlo.
  function cancelCreate() {
    const pending = pendingFood.current
    pendingFood.current = null
    if (creatingFor) focusRequest.current = { kind: 'select', key: creatingFor, center: true }
    openCreate(null)
    void recoverPendingFood(pending).then((food) => food && onFoodCreated(food))
  }

  async function handleCreateFood(input: SaveFoodInput) {
    const key = creatingFor
    const entry = matched.find((candidate) => candidate.key === key)
    if (!entry) return
    setCreating(true)
    const result = await createFood(householdId, input, pendingFoodId(pendingFood.current, entry.key, input))
    setCreating(false)
    pendingFood.current = toPendingFood(entry.key, input, result.savedId)
    if (result.error || !result.food) {
      setCreateError(result.error)
      return
    }
    pendingFood.current = null
    onFoodCreated(result.food)
    chooseFood(entry, result.food.id, result.food)
    setAnnouncement(`Alimento «${result.food.name}» creado y elegido.`)
    focusRequest.current = { kind: 'select', key: entry.key, center: true }
    openCreate(null)
  }

  function chooseProductFor(entry: MatchedLine, product: MercadonaProduct) {
    setChosenProducts((current) => new Map(current).set(product.id, product))
    setDrafts((current) => ({ ...current, [entry.key]: chooseProduct(entry, current[entry.key], product, foods) }))
    setErrors(({ [entry.key]: _cleared, ...rest }) => rest)
  }

  const groups = { new: [] as MatchedLine[], known: [] as MatchedLine[], ignored: [] as MatchedLine[] }
  for (const entry of matched) groups[sectionOf(entry, drafts[entry.key])].push(entry)
  const visibleKeys = [...groups.new, ...groups.known].map((entry) => entry.key)
  const stockedCount = matched.filter((entry) => drafts[entry.key].action === 'stock').length
  const undecided = matched.filter((entry) => drafts[entry.key].action === 'skip').length
  const replaced = markedByLine(
    marked,
    matched.flatMap((entry) =>
      drafts[entry.key].action === 'stock' ? [{ key: entry.key, foodId: drafts[entry.key].foodId }] : [],
    ),
  )

  function submit(event: { preventDefault(): void }) {
    event.preventDefault()
    if (saving) return
    const found: Record<string, LineProblem> = {}
    for (const entry of matched) {
      const problem = lineProblem(entry, drafts[entry.key])
      if (problem) found[entry.key] = problem
    }
    setErrors(found)
    if (Object.keys(found).length > 0) {
      // Las filas con error se abren: la compacta no tiene ni campo ni mensaje.
      setDrafts((current) =>
        Object.fromEntries(Object.entries(current).map(([key, draft]) => [key, key in found ? { ...draft, editing: true } : draft])),
      )
      if (formRef.current) focusInvalid(formRef.current)
      return
    }
    const decisions = new Map<string, LineDecision>()
    for (const entry of matched) {
      const decision = decisionOf(entry, drafts[entry.key])
      if (decision) decisions.set(entry.key, decision)
    }
    const actions = [...decisions.values()].map((decision) => decision.action)
    const payload = importPayload(receipt, matched, decisions, listWeek)
    const lines = payload.lines.map((line) => {
      const found = separate.has(line.alias) ? undefined : replaced.get(line.alias)
      return line.action === 'stock' && found ? { ...line, replaces: found.ids } : line
    })
    onSave({ ...payload, lines }, {
      stocked: actions.filter((action) => action === 'stock').length,
      ignored: actions.filter((action) => action === 'ignore').length,
      skipped: actions.filter((action) => action === 'skip').length,
    })
  }

  function ignore(entry: MatchedLine) {
    focusRequest.current = { kind: 'next', key: entry.key, order: visibleKeys }
    setAnnouncement(`Ignorada: ${entry.line.description}`)
    update(entry.key, { action: 'ignore', foodId: NOT_CHOSEN, gramsText: '', productId: null, productChosen: false, editing: false })
  }

  function reopen(entry: MatchedLine) {
    focusRequest.current = { kind: 'select', key: entry.key }
    const { action } = drafts[entry.key]
    update(entry.key, { action: action === 'ignore' ? 'skip' : action, editing: true })
  }

  // El producto elegido de una línea: el del buscador, una propuesta o el que ya tiene algún alimento.
  const productOf = (entry: MatchedLine): MercadonaProduct | null => {
    const id = drafts[entry.key].productId
    if (id === null) return null
    return (
      chosenProducts.get(id) ??
      suggestions.get(entry.key)?.find((candidate) => candidate.id === id) ??
      foods.find((food) => food.mercadonaProduct?.id === id)?.mercadonaProduct ??
      null
    )
  }

  const renderRow = (entry: MatchedLine) => (
    <ReceiptLineRow
      key={entry.key}
      entry={entry}
      draft={drafts[entry.key]}
      foods={foods}
      foodsById={foodsById}
      suggestions={suggestions.get(entry.key) ?? []}
      product={productOf(entry)}
      error={errors[entry.key]?.message ?? null}
      onChooseFood={(foodId) => chooseFood(entry, foodId)}
      onChooseProduct={(product) => chooseProductFor(entry, product)}
      onGrams={(gramsText) => update(entry.key, { gramsText })}
      onIgnore={() => ignore(entry)}
      onEdit={() => reopen(entry)}
      onCreateFood={(name) => startCreate(entry.key, name)}
      marked={
        replaced.has(entry.key)
          ? {
              grams: replaced.get(entry.key)!.grams,
              replace: !separate.has(entry.key),
              onChange: (replace: boolean) =>
                setSeparate((current) => {
                  const next = new Set(current)
                  if (replace) next.delete(entry.key)
                  else next.add(entry.key)
                  return next
                }),
            }
          : null
      }
    />
  )

  const creatingEntry = matched.find((entry) => entry.key === creatingFor)
  // La región viva va siempre en primer lugar y en las dos vistas: así sigue montada y lo que aparece se anuncia.
  const live = (
    <p key="live" role="status" aria-live="polite" className="sr-only">
      {announcement}
    </p>
  )
  if (creatingEntry) {
    return (
      <>
        {live}
        <QuickFoodForm
          initial={{
            ...quickFoodDraft({
              name: sentenceCase(creatingEntry.line.description),
              store: 'mercadona',
              mercadonaProduct: productOf(creatingEntry),
            }),
            // Lo que se buscó en el desplegable manda sobre el nombre de la línea y el del producto.
            ...(typedName ? { name: typedName } : {}),
          }}
          backLabel="Volver al ticket"
          context={`Para la línea «${sentenceCase(creatingEntry.line.description)}»`}
          busy={creating}
          error={createError}
          onSubmit={(_, input) => void handleCreateFood(input)}
          onCancel={cancelCreate}
        />
      </>
    )
  }

  const warnings = receiptWarnings(receipt)
  const summary = errorSummary(Object.values(errors))
  return (
    <>
    {live}
    <form ref={formRef} onSubmit={submit} noValidate className="flex flex-col gap-3">
      <p className="text-body text-muted-foreground">
        {formatDayLong(receipt.purchasedOn)} · {matched.length} líneas
      </p>
      {/* Las regiones vivas están siempre montadas: así lo que aparece en ellas se anuncia. */}
      <div role="status" className="empty:hidden">
        {warnings.length > 0 && (
          <div className="flex gap-2 rounded-card bg-warning-soft p-3 text-body text-warning-foreground">
            <TriangleAlert className="mt-0.5 size-5 shrink-0" strokeWidth={1.9} aria-hidden />
            <div className="flex flex-col gap-1 tabular-nums">
              {warnings.map((warning) => (
                <p key={warning}>{warning}</p>
              ))}
            </div>
          </div>
        )}
      </div>
      {productsWarning &&<p className="text-body text-muted-foreground">{productsWarning}</p>}
      {markedWarning && <p className="text-body text-muted-foreground">{markedWarning}</p>}
      <Segmented label="Marcar como comprado en la lista de" showLabel options={weekOptions} value={listWeek} onChange={setListWeek} />
      {groups.new.length > 0 && (
        <section className="flex flex-col gap-2">
          <h2 className="mt-3 text-section">Por decidir ({groups.new.length})</h2>
          <ul className="flex flex-col gap-2">{groups.new.map(renderRow)}</ul>
        </section>
      )}
      {groups.known.length > 0 && (
        <section className="flex flex-col gap-2">
          <h2 className="mt-3 text-section">Ya conocidas ({groups.known.length})</h2>
          <ul className="flex flex-col gap-2">{groups.known.map(renderRow)}</ul>
        </section>
      )}
      {groups.ignored.length > 0 && (
        <details className="group flex flex-col gap-2">
          <summary className="mt-3 flex min-h-11 cursor-pointer items-center justify-between text-section">
            Ignoradas ({groups.ignored.length})
            <ChevronDown className="size-5 text-muted-foreground transition-transform group-open:rotate-180 motion-reduce:transition-none" strokeWidth={1.9} aria-hidden />
          </summary>
          <ul className="mt-2 flex flex-col gap-2">{groups.ignored.map(renderRow)}</ul>
        </details>
      )}
      {summary && (
        <p role="alert" className="text-body text-destructive">
          {summary}
        </p>
      )}
      {saveError && (
        <p role="alert" className="text-body text-destructive">
          {saveError}
        </p>
      )}
      {alreadyImported ? (
        <Button type="button" data-primary onClick={() => onSeeList(listWeek)}>
          Ver la lista
        </Button>
      ) : (
        <>
          {undecided > 0 && (
            <p className="text-body text-muted-foreground">
              <span className="tabular-nums">{undecided}</span>{' '}
              {undecided === 1
                ? 'línea sin decidir no entra al stock. Si la quieres, añádela en Stock.'
                : 'líneas sin decidir no entran al stock. Si las quieres, añádelas en Stock.'}
            </p>
          )}
          <Button type="submit" data-primary disabled={saving}>
            {saving ? 'Añadiendo…' : stockedCount > 0 ? `Añadir ${stockedCount} al stock` : 'Guardar el ticket'}
          </Button>
        </>
      )}
    </form>
    </>
  )
}
