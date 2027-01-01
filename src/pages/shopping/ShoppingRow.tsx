import { Ban, Calculator, ChevronRight, Info, SlidersHorizontal, TriangleAlert, X } from 'lucide-react'
import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react'
import { Link } from 'react-router'
import { AmountWithUnit } from '@/components/AmountWithUnit'
import { ChoiceInput } from '@/components/ChoiceInput'
import { pulse } from '@/components/usePulseOnChange'
import { ProductThumb } from '@/components/ProductThumb'
import { Segmented } from '@/components/Segmented'
import { Button } from '@/components/ui/button'
import { LOCATION_LABEL, options, STORE_LABEL, type StorageLocation, type StoreKind } from '@/lib/catalogLabels'
import type { Food } from '@/lib/foods'
import { DEFAULT_HOUSEHOLD_UNIT, formatWanted } from '@/lib/householdUnits'
import { productFormatText } from '@/lib/mercadonaFormat'
import { purchaseAccount } from '@/lib/purchaseAccount'
import { convertText, GRAMS_UNIT, toGrams } from '@/lib/amountUnits'
import { parseAmount } from '@/lib/fractions'
import { formatNumber } from '@/lib/nutrition'
import { purchaseAmountParts, purchaseAmountText, purchaseFormat, roundPurchase, usesDefaultStep } from '@/lib/purchaseRounding'
import { type ShoppingRow as Row } from '@/lib/shoppingList'
import type { ListScope } from '@/lib/shoppingRange'
import { pluralizeUnit } from '@/lib/text'
import { ROUTES } from '@/routes/paths'
import { cn } from '@/lib/utils'
import { RowDetails, type RowFact } from './RowDetails'
import { RowAccount } from './RowAccount'
import { RowPanelFrame } from './RowPanelFrame'
import { WantedEditor } from './WantedEditor'
import { SwapFood } from './SwapFood'
import type { OnCreateFood } from './useShoppingNewFood'
import { SwipeRow, type SwipeAction } from './SwipeRow'
import { useAutoClose } from './useAutoClose'

const LOCATION_OPTIONS = options(LOCATION_LABEL)
const STORE_OPTIONS = options(STORE_LABEL)
const MAX_GRAMS = 100000
const TO_TASTE_TEXT = 'a gusto'
// Foto del producto, para reconocerlo en el lineal.
const THUMB_SIZE = 36
// Al bajar de línea, la cifra no se separa de su unidad («≈520 g»).
const keepUnits = (text: string) => text.replace(/(\d) (?=\p{L})/gu, '$1 ')

const NOTE_TEXT = { batch: 'Incluye una tanda', shake: 'Para el batido', extra: 'Añadido a mano', restock: 'Queda poco en casa' } as const
const SCOPE_TEXT: Record<ListScope, string> = { week: 'esta semana', diet: 'hasta el final de la dieta' }

// «2 packs»: la cifra grande y la unidad pequeña, como en el resto de la lista.
function WantedText({ text }: { text: string }) {
  const [value, ...unit] = text.split(' ')
  return (
    <span>
      <span className="text-quantity">{value}</span>
      <span className="text-xs font-semibold text-muted-foreground"> {unit.join(' ')}</span>
    </span>
  )
}

// Un alimento «hay / no hay»: sin cantidad que cerrar, solo cuánto pide el plan para orientar (si se sabe).
function presenceText(pieces: number | null, food: Food, scope: ListScope): string | null {
  const unit = food.units.find((candidate) => candidate.id === food.portionUnitId)
  if (pieces === null || !unit) return null
  return `Lo que te apetezca · ≈ ${pluralizeUnit(pieces, unit.name)} ${SCOPE_TEXT[scope]}`
}

// De dónde sale la cantidad.
const noteLines = (row: Row): string[] => row.notes.map((note) => NOTE_TEXT[note])

const gramsText = (grams: number) => purchaseAmountText({ grams, units: null, unitName: null })

// Mejora 87: lo que hay en casa en otra forma.
function swapText(swap: NonNullable<Row['swap']>): string {
  const where = swap.frozen ? ' (congelado)' : ''
  if (swap.accepted) return keepUnits(`Contando ${gramsText(swap.grams)} de ${swap.name}${where} de casa`)
  return keepUnits(`En casa hay ${gramsText(swap.available)} de ${swap.name}${where}`)
}

// «Bandeja · ≈520 g» → «Bandeja ≈520 g»: en la línea de datos, el punto separa un dato de otro.
const packageText = (format: string) => format.replace(/^([^·\d]+) · /, '$1 ')

function withPurchaseUnit(food: Food): Array<{ name: string; grams: number }> {
  const format = purchaseFormat(food)
  if (format.kind !== 'unit' || food.units.some((unit) => unit.name === format.name && unit.grams === format.grams)) return food.units
  return [...food.units, { name: format.name, grams: format.grams }]
}

// Qué panel de la fila está abierto debajo de ella. En toda la lista solo hay uno: lo decide `ShoppingPage`.
export type RowPanel = 'details' | 'why' | 'edit' | 'wanted'

// Un fallo de la fila; con `stockLink` acaba en un enlace a Stock para ajustar la compra.
export type RowError = { message: string; stockLink: boolean }

type ShoppingRowProps = {
  // Nombres de la casa, para decir de quién es lo que va en lugar de otra cosa (issue 244).
  personNames?: ReadonlyMap<string, string>
  row: Row
  food: Food
  // El sitio que propone el editor al comprar.
  place: StorageLocation
  // Con la marca ya aplicada (la fila la cambia al instante al marcar).
  checked: boolean
  busy: boolean
  // % de margen de la casa, para la cuenta de la fila.
  marginPct: number
  error: RowError | null
  // Id del alimento si la fila está en una tienda pendiente (para llevar el foco a la siguiente).
  pendingId?: string
  // Se está yendo de su tienda (se pliega) o acaba de llegar a su grupo (entra): solo animan, no cambian nada.
  leaving?: boolean
  entering?: boolean
  // Con tienda, la fila va en «Comprado»: dice de dónde viene y deja las notas, que ahí sobran.
  storeLabel?: string
  // Hasta dónde llega la lista: lo dicen las filas «hay / no hay».
  scope: ListScope
  // El panel que esta fila tiene abierto (null = ninguno) y cómo abrir o cerrar uno. Abrir otro en cualquier fila reemplaza al abierto.
  panel: RowPanel | null
  onPanel: (panel: RowPanel | null) => void
  onDismissError: () => void
  onToggle: () => void
  // Quitar de la lista un producto de la casa que aún no se ha comprado (lo borra del catálogo de la casa).
  onRemove?: () => void
  // «Esta vez no»: sacar la fila de la lista de esta semana de compra porque se resolverá con lo de casa.
  onSkip?: () => void
  // Cambiar este alimento por otro en toda la dieta: los alimentos entre los que elegir y la acción (devuelve el error).
  swapChoices?: readonly Food[]
  onSwap?: (to: Food) => Promise<string | null>
  onCreateFood: OnCreateFood
  // Compra con otra cantidad (en gramos) y otro sitio.
  onBuy: (grams: number, location: StorageLocation) => Promise<boolean>
  // Cambiar dónde se compra el alimento (devuelve el error). La fila pasa a la otra tienda.
  onChangeStore?: (store: StoreKind) => Promise<string | null>
  // Cambiar o quitar cuánto comprar de un producto de casa (devuelve el error).
  onSetWanted?: (quantity: number | null) => Promise<string | null>
  // Guardar cuánto trae el paquete de un alimento que se pide suelto (devuelve el error).
  onSavePack?: (grams: number) => Promise<string | null>
  // Usar (o dejar de usar) el equivalente de casa que propone la fila.
  onUseEquivalent?: (use: boolean) => void
}

export function ShoppingRow({ row, food, place, checked, busy, marginPct, error, pendingId, leaving = false, entering = false, storeLabel, scope, panel, onPanel, onDismissError, onToggle, onRemove, onSkip, swapChoices, onSwap, onBuy, onChangeStore, onSetWanted, onSavePack, onCreateFood, onUseEquivalent, personNames }: ShoppingRowProps) {
  const editorId = useId()
  const errorId = useId()
  const whyId = useId()
  const textId = useId()
  const amountId = useId()
  const detailsId = useId()
  const wantedId = useId()
  // En una fila ya comprada por envases, el editor propone un envase más; si no, lo que falta. Sin cantidad
  // que proponer («a gusto» o comprar más a peso) el editor abre vacío: precargar el paso de compra
  // inventaba gramos que nadie ha comprado (issue 305).
  const purchaseFmt = purchaseFormat(food)
  const proposal = !checked && row.toBuy ? row.toBuy : checked && purchaseFmt.kind === 'unit' ? roundPurchase(1, food) : null
  // Las unidades del alimento y, si se compra por el envase de su producto de Mercadona, esa unidad también.
  const units = withPurchaseUnit(food)
  const editorRef = useRef<HTMLDivElement>(null)
  const whyBoxRef = useRef<HTMLDivElement>(null)
  const detailsBoxRef = useRef<HTMLDivElement>(null)
  const detailsRef = useRef<HTMLButtonElement>(null)
  const gearRef = useRef<HTMLButtonElement>(null)
  const whyRef = useRef<HTMLButtonElement>(null)
  const amountRef = useRef<HTMLButtonElement>(null)
  const figureRef = useRef<HTMLSpanElement>(null)
  const checkboxRef = useRef<HTMLInputElement>(null)
  const wantedRef = useRef<HTMLButtonElement>(null)
  const wantedBoxRef = useRef<HTMLFormElement>(null)
  // Desde qué botón se abrió el editor (la cantidad o «Ajustar»): Escape devuelve ahí el foco.
  const editorOrigin = useRef<HTMLButtonElement>(null)
  const editing = panel === 'edit'
  // La cuenta («Por qué») ocupa el sitio del editor: es para mirar, no para ajustar.
  const account = purchaseAccount(row, food, marginPct)
  const showWhy = panel === 'why' && account !== null
  const showDetails = panel === 'details'
  const showWanted = panel === 'wanted' && onSetWanted !== undefined
  const [quantity, setQuantity] = useState('')
  const [unit, setUnit] = useState(GRAMS_UNIT.key)
  const [location, setLocation] = useState<StorageLocation>(place)
  const [formError, setFormError] = useState<string | null>(null)
  // Comercio elegido mientras se guarda (se ve al momento; si falla, vuelve al del alimento).
  const [pendingStore, setPendingStore] = useState<StoreKind | null>(null)

  // La fila se cierra al pulsar una acción: el foco pasa a lo que se acaba de abrir, no se queda en un botón tapado.
  useEffect(() => {
    if (editing) editorRef.current?.focus()
  }, [editing])
  useEffect(() => {
    if (showWhy) whyBoxRef.current?.focus()
  }, [showWhy])
  useEffect(() => {
    if (showDetails) detailsBoxRef.current?.focus()
  }, [showDetails])
  useEffect(() => {
    if (showWanted) wantedBoxRef.current?.focus()
  }, [showWanted])

  // Cada apertura del editor parte de la propuesta (o vacío, issue 305), también cuando lo abre marcar una
  // fila «a gusto» desde la casilla y no un botón de la fila: nada de lo escrito en una apertura anterior.
  const [wasEditing, setWasEditing] = useState(false)
  if (editing !== wasEditing) {
    setWasEditing(editing)
    if (editing) {
      setQuantity(proposal ? formatNumber(proposal.units ?? proposal.grams, 2).replace('.', ',') : '')
      setUnit(proposal?.unitName ?? (purchaseFmt.kind === 'unit' ? purchaseFmt.name : GRAMS_UNIT.key))
      setLocation(place)
      setFormError(null)
    }
  }

  function openEditor(origin: { current: HTMLButtonElement | null }) {
    if (!editing) editorOrigin.current = origin.current
    onPanel(editing ? null : 'edit')
  }

  // Cerrar el editor o «Detalles» (a mano o porque se abre otro panel) se lleva sus avisos: sin él no se sabría a qué se
  // refieren.
  const previousPanel = useRef<RowPanel | null>(null)
  useEffect(() => {
    const previous = previousPanel.current
    if ((previous === 'edit' || previous === 'details') && previous !== panel) {
      onDismissError()
      setFormError(null)
    }
    previousPanel.current = panel
  }, [panel, onDismissError])

  const closeEditor = () => onPanel(null)
  // Al cerrar la cuenta, el foco vuelve a la cantidad, se abriera desde donde se abriera.
  function closeAccount() {
    onPanel(null)
    amountRef.current?.focus()
  }

  // Escape cierra lo abierto debajo y deja el foco en su botón (que vuelve a descubrir las acciones).
  function closeOnEscape(event: KeyboardEvent) {
    if (event.key !== 'Escape' || (!editing && !showWhy && !showDetails && !showWanted)) return
    event.stopPropagation()
    if (showWanted) {
      onPanel(null)
      wantedRef.current?.focus()
    } else if (editing) {
      closeEditor()
      editorOrigin.current?.focus()
    } else if (showWhy) {
      closeAccount()
    } else {
      onPanel(null)
      detailsRef.current?.focus()
    }
  }

  const unitChoices = [GRAMS_UNIT, ...units.map((candidate) => ({ key: candidate.name, label: candidate.name, grams: candidate.grams }))]
  const chosenUnit = unitChoices.find((candidate) => candidate.key === unit) ?? GRAMS_UNIT
  const typed = parseAmount(quantity)
  const typedGrams = typed === null ? 0 : toGrams(typed, chosenUnit)

  // Al cambiar de unidad se mantienen los gramos.
  function changeUnit(key: string) {
    const next = unitChoices.find((candidate) => candidate.key === key) ?? GRAMS_UNIT
    setQuantity((text) => convertText(text, chosenUnit, next))
    setUnit(next.key)
  }

  async function changeStore(store: StoreKind) {
    if (!onChangeStore || store === food.store || pendingStore !== null) return
    setFormError(null)
    setPendingStore(store)
    const failed = await onChangeStore(store)
    setPendingStore(null)
    if (failed) setFormError(failed)
  }

  async function buy() {
    const grams = typedGrams
    if (grams <= 0) return setFormError('Pon una cantidad mayor que 0.')
    if (grams > MAX_GRAMS) return setFormError('Esa cantidad es demasiado grande.')
    setFormError(null)
    if (await onBuy(grams, location)) onPanel(null)
  }

  const orientation = row.presence && !row.household ? presenceText(row.presence.pieces, food, scope) : null
  const ownNotes = orientation ? [orientation, ...noteLines(row)] : noteLines(row)
  const product = food.mercadonaProduct
  const amount = row.toBuy ? purchaseAmountParts(row.toBuy) : { value: TO_TASTE_TEXT, unit: '' }
  const format = product ? packageText(productFormatText(product)) : ''
  // Lo que no cabe en una lista de la compra: se mira en «Detalles». En «Comprado» solo queda el envase.
  const facts: RowFact[] = [
    { label: 'Envase', value: format },
    // Lo demás de la cantidad lo dice su cuenta; un «hay / no hay» no la tiene y conserva su orientación.
    ...(storeLabel || !row.presence ? [] : [{ label: 'Nota', value: ownNotes.join(' · ') }]),
  ]
    .filter((fact) => fact.value !== '')
    .map((fact) => ({ ...fact, value: keepUnits(fact.value) }))
  const shownError = error?.message ?? formError
  const swappable = onSwap !== undefined && swapChoices !== undefined && !row.household
  // Allí se cambian también la tienda y el alimento: sale aunque la fila no tenga datos.
  const hasDetails = facts.length > 0 || onChangeStore !== undefined || swappable
  // La cantidad de casa se oculta sola a los 30 s sin tocarla; el editor, «Detalles» y la cuenta, no.
  useAutoClose(wantedBoxRef, showWanted, busy, () => {
    const hadFocus = wantedBoxRef.current?.contains(document.activeElement) ?? false
    onPanel(null)
    if (hadFocus) wantedRef.current?.focus()
  })
  const removable = (row.household || row.notes.includes('extra')) && !checked && onRemove !== undefined
  const skippable = !row.household && !checked && onSkip !== undefined
  const skipLabel = `Esta vez no compro ${row.name}`
  const removeLabel = row.household ? `Quitar ${row.name} de la lista` : `Quitar lo añadido de ${row.name}`

  const actions: SwipeAction[] = []
  if (hasDetails) {
    actions.push({
      ref: detailsRef,
      text: 'Detalles',
      label: `Detalles de ${row.name}`,
      icon: Info,
      tone: 'tint',
      expanded: showDetails,
      controls: detailsId,
      onClick: () => onPanel(showDetails ? null : 'details'),
    })
  }
  if (account) {
    actions.push({
      ref: whyRef,
      text: 'Por qué',
      label: `Por qué esa cantidad de ${row.name}`,
      icon: Calculator,
      tone: 'tint',
      expanded: showWhy,
      controls: whyId,
      onClick: () => onPanel(showWhy ? null : 'why'),
    })
  }
  // Un «hay / no hay» no tiene cantidad que ajustar: en su lugar se puede quitar.
  if (!row.presence) {
    actions.push({
      ref: gearRef,
      text: 'Ajustar',
      label: `Ajustar ${row.name}`,
      icon: SlidersHorizontal,
      tone: 'primary',
      disabled: busy,
      expanded: editing,
      controls: editorId,
      onClick: () => openEditor(gearRef),
    })
  } else if (removable) {
    actions.push({ text: 'Quitar', label: removeLabel, icon: X, tone: 'destructive', disabled: busy, onClick: onRemove })
  }
  // Un «hay / no hay» no tiene editor: «Esta vez no» va como acción de la fila.
  if (row.presence && skippable) {
    actions.push({ text: 'Esta vez no', label: skipLabel, icon: Ban, tone: 'tint', disabled: busy, onClick: onSkip })
  }

  return (
    <li
      aria-busy={busy}
      data-pending-food={pendingId}
      onKeyDown={closeOnEscape}
      className={cn(
        'grid transition-[grid-template-rows,opacity] duration-200 ease-standard motion-reduce:transition-none',
        leaving ? 'grid-rows-[0fr] opacity-0' : 'grid-rows-[1fr]',
        entering && 'animate-in fade-in-0 slide-in-from-top-2 duration-300 ease-standard motion-reduce:animate-none',
      )}
    >
      <div className={cn('flex min-h-12 min-w-0 flex-col', leaving && 'min-h-0 overflow-hidden')}>
        <SwipeRow actions={actions}>
          {/* La línea separadora va con la fila y no llega a los bordes de la tarjeta. */}
          <div className="px-3.5">
            {/* Una línea por producto, como en cualquier lista de la compra. */}
            <div data-row-line className="flex min-h-[3.25rem] items-center gap-3 border-border py-1">
              {/* Toda la fila marca; solo la cantidad hace otra cosa (la corrige). */}
              <label data-row-tap className="flex min-w-0 flex-1 cursor-pointer items-center gap-3 self-stretch">
                {/* Los márgenes dejan 44 px de casilla sin separarla de la foto. */}
                <span className="-mx-[0.6875rem] flex size-11 shrink-0 items-center justify-center">
                  <ChoiceInput
                    ref={checkboxRef}
                    type="checkbox"
                    checked={checked}
                    aria-disabled={busy}
                    className="aria-disabled:opacity-50"
                    onChange={() => {
                      if (busy) return
                      // Con el editor abierto, marcar es «Comprado» con lo escrito: la cantidad de la lista
                      // no puede pisar un 0 ni otra cifra sin avisar (issue 308).
                      if (editing && !checked) void buy()
                      else onToggle()
                    }}
                    aria-labelledby={row.presence ? textId : `${textId} ${amountId}`}
                    aria-describedby={shownError ? errorId : undefined}
                  />
                </span>
                {product && (
                  <span className={cn('shrink-0 empty:hidden', checked && 'opacity-60')}>
                    <ProductThumb url={product.thumbnailUrl} size={THUMB_SIZE} fallback="none" />
                  </span>
                )}
                {/* El nombre baja de línea antes que mover la cantidad (hasta 3; entero en el tooltip). */}
                <span className="flex min-w-0 flex-1 flex-col">
                  <span
                    id={textId}
                    title={row.name}
                    className={cn('line-clamp-3 break-words text-body font-[650]', checked && 'strike-in text-muted-foreground line-through')}
                  >
                    {row.name}
                  </span>
                  {row.household && <span className="text-label font-normal text-muted-foreground">Producto de casa</span>}
                </span>
              </label>
              {row.household && onSetWanted && (
                <button
                  ref={wantedRef}
                  type="button"
                  aria-label={`Cambiar la cantidad de ${row.name}`}
                  aria-expanded={showWanted}
                  aria-controls={wantedId}
                  disabled={busy}
                  onClick={() => onPanel(showWanted ? null : 'wanted')}
                  className={cn(
                    'flex min-h-11 min-w-11 max-w-28 shrink-0 items-center justify-end rounded-inner text-right tabular-nums focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-solid focus-visible:outline-ring disabled:opacity-50',
                    !row.wanted && 'text-label font-semibold text-primary',
                    checked && 'text-muted-foreground',
                  )}
                >
                  {row.wanted ? <WantedText text={formatWanted(row.wanted)} /> : 'Cantidad'}
                </button>
              )}
              {!row.presence && (
                <button
                  ref={amountRef}
                  type="button"
                  aria-label={`Cambiar la cantidad de ${row.name}`}
                  aria-describedby={amountId}
                  aria-expanded={editing}
                  aria-controls={editorId}
                  disabled={busy}
                  onClick={() => openEditor(amountRef)}
                  className="flex min-h-11 min-w-11 shrink-0 items-center justify-end rounded-inner focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-solid focus-visible:outline-ring disabled:opacity-50"
                >
                  {/* La cifra y su unidad no se parten; solo una unidad compuesta («bandejas de 520 g») baja de línea. */}
                  <span
                    id={amountId}
                    ref={figureRef}
                    className={cn('text-right tabular-nums', amount.unit.includes(' ') ? 'max-w-24' : 'whitespace-nowrap', checked && 'text-muted-foreground')}
                  >
                    <span className="text-quantity">{amount.value}</span>
                    {amount.unit && <span className="text-xs font-semibold text-muted-foreground"> {amount.unit}</span>}
                  </span>
                </button>
              )}
            </div>
          </div>
        </SwipeRow>
        <div className="px-3.5 empty:hidden">
        {row.swap && !checked && onUseEquivalent && (
          <div className="flex items-center justify-between gap-2 pb-1">
            <p className="min-w-0 break-words text-label font-normal tabular-nums text-muted-foreground">{swapText(row.swap)}</p>
            <Button
              type="button"
              variant="ghost"
              className="shrink-0 text-primary"
              disabled={busy}
              aria-label={row.swap.accepted ? `No usar ${row.swap.name} por ${row.name}` : `Usar ${row.swap.name} por ${row.name}`}
              onClick={() => onUseEquivalent(!row.swap?.accepted)}
            >
              {row.swap.accepted ? 'No usar' : 'Usar'}
            </Button>
          </div>
        )}
        {hasDetails && showDetails && (
          <RowDetails ref={detailsBoxRef} id={detailsId} name={row.name} facts={facts}>
            {onChangeStore && (
              <div aria-busy={pendingStore !== null}>
                <Segmented
                  label="Dónde se compra"
                  showLabel
                  inPanel
                  twoColumns
                  options={STORE_OPTIONS}
                  value={pendingStore ?? food.store}
                  onChange={(store) => void changeStore(store)}
                />
              </div>
            )}
            {swappable && (
              <div className={cn('flex flex-col', onChangeStore && 'border-t border-border pt-3')}>
                <SwapFood food={food} choices={swapChoices} onSwap={onSwap} onCreateFood={onCreateFood} />
              </div>
            )}
          </RowDetails>
        )}
        {showWanted && onSetWanted && (
          <WantedEditor
            ref={wantedBoxRef}
            id={wantedId}
            name={row.name}
            wanted={row.wanted ?? null}
            unit={food.householdUnit ?? DEFAULT_HOUSEHOLD_UNIT}
            busy={busy}
            onSave={async (quantity) => {
              const failed = await onSetWanted(quantity)
              if (!failed) onPanel(null)
              return failed
            }}
          />
        )}
        <RowPanelFrame signal={editing ? 'edit' : showWhy ? 'why' : null}>
        {editing && (
          <div id={editorId} ref={editorRef} tabIndex={-1} role="group" aria-label={`Ajuste de ${row.name}`} className="mb-2 flex flex-col gap-3 rounded-inner bg-secondary p-2.5">
            {!checked && row.toBuy === null && <p className="text-label text-muted-foreground">Va «a gusto», sin cantidad en la lista: pon cuánto has comprado.</p>}
            <AmountWithUnit label="Cantidad" value={quantity} onChange={setQuantity} unit={chosenUnit} units={unitChoices} onUnitChange={changeUnit} />
            {account && row.toBuy && (
              <Button type="button" variant="ghost" className="h-auto min-h-11 w-full justify-start px-0 whitespace-normal text-primary tabular-nums" onClick={() => onPanel('why')}>
                <Calculator strokeWidth={1.9} aria-hidden />
                <span className="flex-1 text-left">Por qué {purchaseAmountText(row.toBuy)}</span>
                <ChevronRight strokeWidth={1.9} aria-hidden />
              </Button>
            )}
            <Segmented label="Dónde lo guardas" showLabel inPanel options={LOCATION_OPTIONS} value={location} onChange={setLocation} />
            <Button type="button" disabled={busy} onClick={() => void buy()}>
              {checked ? 'Comprar más' : 'Comprado'}
            </Button>
            {(skippable || removable) && (
              <div className="flex flex-wrap justify-center gap-2">
                {skippable && (
                  <Button type="button" variant="ghost" disabled={busy} aria-label={skipLabel} onClick={onSkip}>
                    <Ban strokeWidth={1.9} aria-hidden />
                    Esta vez no
                  </Button>
                )}
                {/* Lo añadido a mano se quita desde aquí: junto a las comidas se borraba sin querer. */}
                {removable && (
                  <Button type="button" variant="ghost" disabled={busy} aria-label={removeLabel} onClick={onRemove}>
                    <X strokeWidth={1.9} aria-hidden />
                    Quitar lo añadido
                  </Button>
                )}
              </div>
            )}
          </div>
        )}
        {showWhy && row.toBuy && (
          <RowAccount
            ref={whyBoxRef}
            id={whyId}
            name={row.name}
            account={account}
            toBuy={row.toBuy}
            names={personNames}
            onSavePack={
              onSavePack && food.location === 'pantry' && usesDefaultStep(food)
                ? async (grams) => {
                    const failed = await onSavePack(grams)
                    // La cifra de la fila cambia con el paquete: pulsa como las de la cuenta.
                    if (!failed) pulse(figureRef.current)
                    return failed
                  }
                : undefined
            }
            onClose={closeAccount}
          />
        )}
        </RowPanelFrame>
        {shownError && (
          <p id={errorId} role="alert" className="flex items-start gap-2 pb-1 text-body text-destructive">
            <TriangleAlert className="mt-0.5 size-4 shrink-0" strokeWidth={1.9} aria-hidden />
            <span>
              {shownError}
              {error?.stockLink && (
                <>
                  {' '}
                  <Link to={ROUTES.stock} className="underline">
                    ajústala en Stock
                  </Link>
                  .
                </>
              )}
            </span>
          </p>
        )}
        </div>
      </div>
    </li>
  )
}
