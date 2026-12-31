import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router'
import { useAuth } from '@/auth/useAuth'
import { BackLink } from '@/components/BackLink'
import { useBackTarget } from '@/components/useBackTarget'
import { ReceiptSkeleton } from '@/components/screenSkeletons'
import { PageHeader } from '@/components/PageHeader'
import { Button } from '@/components/ui/button'
import { Card, CardDescription } from '@/components/ui/card'
import { LOAD_FAILED, RECEIPT_ALREADY_IMPORTED } from '@/lib/catalogErrors'
import { fetchFoods, type Food } from '@/lib/foods'
import { suggestMercadonaProducts } from '@/lib/mercadona'
import type { MercadonaProduct } from '@/lib/mercadonaFormat'
import type { ParsedReceipt } from '@/lib/receipt/parseReceipt'
import { readReceiptFile } from '@/lib/receipt/receiptFile'
import { fetchMarkedPurchases, type MarkedPurchase } from '@/lib/receipt/markedPurchases'
import { matchReceipt, receiptAlias, type ImportPayload, type MatchedLine, type ReceiptAlias } from '@/lib/receipt/receiptMatch'
import { markReceiptPresence } from '@/lib/receipt/receiptPresence'
import { fetchReceiptAliases, importReceipt } from '@/lib/receipt/receipts'
import { takeSharedTicket } from '@/lib/receipt/sharedTicket'
import { ROUTES } from '@/routes/paths'
import { PlanLoadError } from '../plan/PlanLoadError'
import { ReceiptReview, type ReceiptSummary } from './ReceiptReview'
import { ReceiptUploadCard } from './ReceiptUploadCard'

const SHARED_PARAM = 'compartido'
const SHARED_OK = '1'
const SHARED_MISSING = 'No ha llegado el PDF. Elígelo a mano.'
const byName = new Intl.Collator('es')
const PRODUCTS_WARNING = 'No hemos podido cargar los productos de Mercadona.'
const MARKED_WARNING = 'No hemos podido mirar lo que marcaste en la lista: si ya lo habías apuntado, se sumará.'
const NO_SUGGESTIONS: ReadonlyMap<string, MercadonaProduct[]> = new Map()

type Catalog = { foods: Food[]; aliases: ReceiptAlias[] }

type Phase =
  | { kind: 'idle'; message: string | null }
  | { kind: 'reading' }
  | {
      kind: 'review'
      receipt: ParsedReceipt
      matched: MatchedLine[]
      // Productos de Mercadona propuestos por línea (se piden una vez, al leer el ticket).
      suggestions: ReadonlyMap<string, MercadonaProduct[]>
      productsWarning: string | null
      // Lo ya marcado a mano en la lista por esos días.
      marked: MarkedPurchase[]
      markedWarning: string | null
      saving: boolean
      saveError: string | null
      alreadyImported: boolean
    }
  // unmarked: alimentos «hay / no hay» del ticket de los que no se ha podido apuntar que hay.
  | { kind: 'done'; summary: ReceiptSummary; listWeek: string; unmarked: string[] }

const seeListPath = (week: string) => `${ROUTES.shopping}?semana=${week}`

function summaryText({ stocked, ignored, skipped }: ReceiptSummary): string {
  const parts = [
    stocked > 0 && `${stocked} ${stocked === 1 ? 'producto' : 'productos'} al stock`,
    ignored > 0 && `${ignored} ${ignored === 1 ? 'ignorado' : 'ignorados'}`,
    skipped > 0 && `${skipped} sin meter`,
  ].filter(Boolean)
  return parts.join(' · ')
}

// Subir (o recibir por «Compartir») el PDF del ticket de Mercadona → revisar las líneas → meterlas en el stock.
export function ReceiptPage() {
  const auth = useAuth()
  const householdId = auth.status === 'signedIn' ? (auth.membership?.householdId ?? null) : null
  const navigate = useNavigate()
  const [params, setParams] = useSearchParams()
  const target = useBackTarget({ to: ROUTES.stock, label: 'Stock' })
  const sharedRef = useRef(params.get(SHARED_PARAM))
  const sharedHandled = useRef(false)
  // Candado del guardado: dos envíos seguidos no mandan dos llamadas.
  const savingRef = useRef(false)

  const [catalog, setCatalog] = useState<Catalog | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [phase, setPhase] = useState<Phase>({ kind: 'idle', message: null })

  const [reloads, setReloads] = useState(0)
  // Sub-vista «Nuevo alimento» dentro de la revisión: se oculta la cabecera de la pantalla.
  const [creatingFood, setCreatingFood] = useState(false)

  useEffect(() => {
    if (!householdId) return
    let ignore = false
    Promise.all([fetchFoods(householdId, { withHousehold: true }), fetchReceiptAliases(householdId)]).then(([foods, aliases]) => {
      if (ignore) return
      if (!foods.data || !aliases.data) {
        setLoadError(LOAD_FAILED)
        return
      }
      setLoadError(null)
      setCatalog({ foods: [...foods.data].sort((a, b) => byName.compare(a.name, b.name)), aliases: aliases.data })
    })
    return () => {
      ignore = true
    }
  }, [householdId, reloads])

  // El parámetro solo vale para esta entrada: se quita para que recargar no repita la lectura.
  useEffect(() => {
    if (sharedRef.current) setParams({}, { replace: true })
  }, [setParams])

  const process = useCallback(
    async (file: File, loaded: Catalog) => {
      setPhase({ kind: 'reading' })
      const result = await readReceiptFile(file)
      if (result.error) {
        setPhase({ kind: 'idle', message: result.error.message })
        return
      }
      // Solo las líneas nuevas (sin alias) piden propuestas, y todas en una sola llamada. Si falla, la revisión sigue sin ellas.
      const known = new Set(loaded.aliases.map((alias) => alias.alias))
      const fresh = result.data.lines.map((line) => line.description).filter((description) => !known.has(receiptAlias(description)))
      const [proposals, marked] = await Promise.all([
        // En un ticket puede venir de todo, también casa: propuestas con ámbito 'all'.
        suggestMercadonaProducts(fresh, 'all'),
        householdId ? fetchMarkedPurchases(householdId, result.data.purchasedOn) : null,
      ])
      const suggestions = proposals.data ?? NO_SUGGESTIONS
      const matched = matchReceipt(result.data.lines, loaded.aliases, loaded.foods, suggestions)
      setPhase({
        kind: 'review',
        receipt: result.data,
        matched,
        suggestions,
        productsWarning: proposals.error ? PRODUCTS_WARNING : null,
        marked: marked?.data ?? [],
        markedWarning: marked?.error ? MARKED_WARNING : null,
        saving: false,
        saveError: null,
        alreadyImported: false,
      })
    },
    [householdId],
  )

  useEffect(() => {
    if (!catalog || sharedHandled.current || !sharedRef.current) return
    sharedHandled.current = true
    if (sharedRef.current !== SHARED_OK) {
      setPhase({ kind: 'idle', message: SHARED_MISSING })
      return
    }
    void takeSharedTicket().then((file) => (file ? process(file, catalog) : setPhase({ kind: 'idle', message: SHARED_MISSING })))
  }, [catalog, process])

  const foodsForReview = useMemo(() => catalog?.foods ?? [], [catalog])

  async function save(payload: ImportPayload, summary: ReceiptSummary) {
    if (!householdId || phase.kind !== 'review' || savingRef.current) return
    savingRef.current = true
    setPhase((current) => (current.kind === 'review' ? { ...current, saving: true, saveError: null, alreadyImported: false } : current))
    const result = await importReceipt(householdId, payload)
    const unmarked = result.error ? [] : await markReceiptPresence(householdId, payload, catalog?.foods ?? [])
    savingRef.current = false
    // Solo se aplica el resultado si la pantalla sigue en la revisión: no se pisa «Ticket añadido».
    setPhase((current) => {
      if (current.kind !== 'review') return current
      if (!result.error) return { kind: 'done', summary, listWeek: payload.list_week, unmarked }
      return { ...current, saving: false, saveError: result.error.message, alreadyImported: result.error.message === RECEIPT_ALREADY_IMPORTED }
    })
  }

  const back = <BackLink to={target.to} label={target.label} />
  if (!householdId) return null
  if (!catalog) {
    return (
      <>
        {back}
        <PageHeader title="Ticket de Mercadona" />
        {loadError ? <PlanLoadError message={loadError} onRetry={() => setReloads((count) => count + 1)} /> : <ReceiptSkeleton />}
      </>
    )
  }

  if (phase.kind === 'review') {
    return (
      <>
        {!creatingFood && back}
        {!creatingFood && <PageHeader key="review" title="Revisa el ticket" focusOnMount />}
        <ReceiptReview
          householdId={householdId}
          onCreatingChange={setCreatingFood}
          // No se vuelve a emparejar el ticket (reloads): reiniciaría lo decidido en las demás líneas.
          onFoodCreated={(food) =>
            setCatalog((current) => (current ? { ...current, foods: [...current.foods, food].sort((a, b) => byName.compare(a.name, b.name)) } : current))
          }
          receipt={phase.receipt}
          matched={phase.matched}
          suggestions={phase.suggestions}
          productsWarning={phase.productsWarning}
          marked={phase.marked}
          markedWarning={phase.markedWarning}
          foods={foodsForReview}
          saving={phase.saving}
          saveError={phase.saveError}
          alreadyImported={phase.alreadyImported}
          onSeeList={(week) => navigate(seeListPath(week))}
          onSave={(payload, summary) => void save(payload, summary)}
        />
      </>
    )
  }

  if (phase.kind === 'done') {
    return (
      <>
        {back}
        <PageHeader key="done" title="Ticket añadido" focusOnMount />
        <Card>
          <CardDescription>{summaryText(phase.summary)}</CardDescription>
          {phase.unmarked.length > 0 && (
            <p role="alert" className="text-body text-destructive">
              No hemos podido apuntar que hay: {phase.unmarked.join(', ')}. Márcalo desde Stock, en «Añadir».
            </p>
          )}
          <Button asChild>
            <Link to={seeListPath(phase.listWeek)}>Ver la lista</Link>
          </Button>
          <Button asChild variant="outline">
            <Link to={ROUTES.stock}>Ver stock</Link>
          </Button>
        </Card>
      </>
    )
  }

  return (
    <>
      {back}
      <PageHeader title="Ticket de Mercadona" />
      <ReceiptUploadCard
        reading={phase.kind === 'reading'}
        message={phase.kind === 'idle' ? phase.message : null}
        onFile={(file) => void process(file, catalog)}
      />
    </>
  )
}
