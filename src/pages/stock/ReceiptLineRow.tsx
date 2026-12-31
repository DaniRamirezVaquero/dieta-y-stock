import { useId } from 'react'
import { Field } from '@/components/Field'
import { MercadonaPicker } from '@/components/MercadonaPicker'
import { ProductThumb } from '@/components/ProductThumb'
import { Segmented } from '@/components/Segmented'
import { FoodSearchSelect } from '@/components/FoodSearchSelect'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { LOCATION_LABEL } from '@/lib/catalogLabels'
import type { Food } from '@/lib/foods'
import type { MercadonaProduct } from '@/lib/mercadonaFormat'
import { productSeemsUnrelated } from '@/lib/mercadonaFormat'
import type { SearchOption } from '@/lib/optionSearch'
import { formatNumber, parseDecimal } from '@/lib/nutrition'
import type { MatchedLine } from '@/lib/receipt/receiptMatch'
import { lineGrams } from '@/lib/receipt/receiptMatch'
import { NOT_CHOSEN, type LineDraft } from '@/lib/receipt/reviewDraft'

const SKIP_LABEL = 'No meter en el stock'
// Si la línea va al stock con un alimento que ya no está en la lista, el disparador no puede decir «No meter en el stock».
const FOOD_PLACEHOLDER = 'Elige un alimento'
const SKIP_OPTIONS: ReadonlyArray<SearchOption<string>> = [{ value: NOT_CHOSEN, label: SKIP_LABEL, pinned: true }]

type ReceiptLineRowProps = {
  entry: MatchedLine
  draft: LineDraft
  foods: Food[]
  foodsById: ReadonlyMap<string, Food>
  // Productos de Mercadona propuestos para esta línea y el elegido (null = ninguno).
  suggestions: readonly MercadonaProduct[]
  product: MercadonaProduct | null
  error: string | null
  onChooseFood: (foodId: string) => void
  onChooseProduct: (product: MercadonaProduct) => void
  onGrams: (text: string) => void
  onIgnore: () => void
  onEdit: () => void
  // Abre la sub-vista para crear un alimento sin salir del ticket; `name` es lo buscado, si se buscó algo.
  onCreateFood: (name: string) => void
  // La misma compra ya marcada en la lista (null = nada marcado).
  marked?: { grams: number; replace: boolean; onChange: (replace: boolean) => void } | null
}

const CARD = 'flex flex-col rounded-card bg-card p-3 shadow-recipiente dark:ring-1 dark:ring-border'

// «×2» o «0,856 kg»: lo que se compró según el ticket.
function amountText(entry: MatchedLine): string {
  const { line } = entry
  return line.weightKg === null ? `×${line.count}` : `${formatNumber(line.weightKg, 3)} kg`
}

// «= 900 g · Nevera»: lo que entra al stock con lo escrito, si ya se puede calcular.
function resultText(entry: MatchedLine, draft: LineDraft, food: Food | undefined): string | null {
  if (draft.action !== 'stock' || !food) return null
  if (food.household) return 'Cosa de casa: se apunta que hay'
  const unitGrams = entry.line.weightKg === null ? parseDecimal(draft.gramsText) : null
  const grams = lineGrams(entry.line, { action: 'stock', foodId: food.id, unitGrams, productId: null })
  if (grams === null || grams <= 0) return null
  return `= ${formatNumber(grams, 2)} g · ${LOCATION_LABEL[food.location]}`
}

export function ReceiptLineRow({
  entry,
  draft,
  foods,
  foodsById,
  suggestions,
  product,
  error,
  onChooseFood,
  onChooseProduct,
  onGrams,
  onIgnore,
  onEdit,
  onCreateFood,
  marked,
}: ReceiptLineRowProps) {
  const errorId = useId()
  const productLabelId = useId()
  const food = foodsById.get(draft.foodId)
  const weighed = entry.line.weightKg !== null
  const ignoredRow = draft.action === 'ignore'
  const compact = !ignoredRow && !draft.editing && !error
  const result = resultText(entry, draft, food)
  const suggested = draft.action === 'stock' && entry.status === 'new' && entry.suggestedFoodId === draft.foodId

  const markedChoice = marked && draft.action === 'stock' && (
    <Segmented
      label={`Ya lo marcaste en la lista (${formatNumber(marked.grams, 0)} g)`}
      showLabel
      options={[
        { value: 'replace', label: 'Sustituir' },
        { value: 'both', label: 'Son dos' },
      ]}
      value={marked.replace ? 'replace' : 'both'}
      onChange={(value) => marked.onChange(value === 'replace')}
    />
  )

  const header = (
    <div className="flex items-start justify-between gap-3">
      <p className="text-body font-semibold">{entry.line.description}</p>
      <p className="shrink-0 text-body tabular-nums text-muted-foreground">{amountText(entry)}</p>
    </div>
  )

  if (ignoredRow) {
    return (
      <li data-line={entry.key} className={`${CARD} gap-2`}>
        {header}
        <Button type="button" variant="outline" className="self-start" onClick={onEdit}>
          Meter en el stock
        </Button>
      </li>
    )
  }

  if (compact) {
    const detail = food?.household ? 'cosa de casa' : weighed || !draft.gramsText ? null : `${formatNumber(entry.line.count)} × ${draft.gramsText} g`
    const shown = product ?? food?.mercadonaProduct
    return (
      <li data-line={entry.key} className={`${CARD} gap-2`}>
        {header}
        <div className="grid grid-cols-[1fr_auto] items-center gap-2">
          <div className="flex min-w-0 items-center gap-3">
            {shown && <ProductThumb url={shown.thumbnailUrl} />}
            <div className="flex min-w-0 flex-1 flex-col items-start gap-1">
              <p className="text-body text-muted-foreground tabular-nums">{[food?.name, detail].filter(Boolean).join(' · ')}</p>
              {suggested && <Badge>Sugerido</Badge>}
            </div>
          </div>
          <Button type="button" variant="ghost" onClick={onEdit}>
            Cambiar
          </Button>
        </div>
        {markedChoice}
      </li>
    )
  }

  const unrelated = food && product && draft.action === 'stock' && productSeemsUnrelated(food.name, product)

  return (
    <li data-line={entry.key} className={`${CARD} gap-3`}>
      {header}
      <FoodSearchSelect
        label="Alimento"
        labelAddon={suggested ? <Badge>Sugerido</Badge> : undefined}
        errorId={error ? errorId : undefined}
        placeholder={FOOD_PLACEHOLDER}
        foods={foods}
        groupBy={foods.some((item) => item.household) ? (item) => (item.household ? 'Cosas de casa' : 'Alimentos') : undefined}
        extraOptions={SKIP_OPTIONS}
        // La línea ya tiene su propio selector de producto de Mercadona.
        mercadona={false}
        value={draft.action === 'stock' ? draft.foodId : NOT_CHOSEN}
        onChange={onChooseFood}
        onCreate={(prefill) => onCreateFood(prefill.name)}
      />
      {draft.action === 'stock' && !weighed && !draft.household && (
        <Field
          label="g por unidad"
          inputMode="decimal"
          autoComplete="off"
          placeholder="Ej. 450"
          className="tabular-nums"
          errorId={error ? errorId : undefined}
          value={draft.gramsText}
          onChange={(event) => onGrams(event.target.value)}
        />
      )}
      {error && (
        <p id={errorId} role="alert" className="text-body text-destructive">
          {error}
        </p>
      )}
      {result && <p className="text-body text-muted-foreground tabular-nums">{result}</p>}
      {markedChoice}
      <div role="group" aria-labelledby={productLabelId} className="flex flex-col gap-2">
        <p id={productLabelId} className="text-label font-normal text-muted-foreground">
          Producto de Mercadona (opcional)
        </p>
        <MercadonaPicker
          suggestions={suggestions}
          selectedId={draft.productId}
          onChoose={onChooseProduct}
          label={`Productos para ${entry.line.description}`}
          scope="all"
        />
        {unrelated && <p className="text-body text-muted-foreground">Este producto no parece {food.name}.</p>}
      </div>
      <Button type="button" variant="outline" className="mt-1 self-start" onClick={onIgnore}>
        No volver a preguntar
      </Button>
    </li>
  )
}
