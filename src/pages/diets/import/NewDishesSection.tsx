import { ChevronDown, ChevronRight } from 'lucide-react'
import { useState } from 'react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import type { Catalog, ImportDraft, NewDish } from '@/lib/dietImport'
import { finalReplacementDishId, importDishes, undoOtherDish } from '@/lib/dietMissingDishes'
import { allFoods } from '@/lib/dietImport'
import { dishReviewReason } from '@/lib/dietProblems'
import { CARD_BUTTON_CLASS, readyToggleLabel, ROW_ACTION_CLASS, SUBTITLE_CLASS } from './rowStyles'

export const NEW_DISHES_SECTION_ID = 'diet-new-dishes'
const READY_LIST_ID = `${NEW_DISHES_SECTION_ID}-ready`
const SUMMARY_MAIN_COUNT = 2

type NewDishesSectionProps = {
  draft: ImportDraft
  catalog: Catalog
  onEditDish: (id: string) => void
  onChange: (draft: ImportDraft) => void
  // Pide llevar el foco a la fila de un plato tras «Deshacer» (con aviso).
  onFocusRow: (id: string, message?: string) => void
  // Fila que se estaba editando: si es de un plato listo, la lista de listos arranca abierta para poder enfocarla.
  focusId?: string | null
}

// 'Pollo · Arroz · 4 más': principales primero; sin principales, los dos primeros.
function summarize(dish: NewDish, foodName: (id: string) => string): string {
  const { ingredients } = dish.draft
  const mains = ingredients.filter((item) => item.role === 'main_protein' || item.role === 'main_carb')
  const shown = mains.length > 0 ? mains : ingredients.slice(0, SUMMARY_MAIN_COUNT)
  const parts = shown.map((item) => {
    const name = foodName(item.foodId) || dish.sources[item.key]?.food || '?'
    const isShared = mains.filter((main) => main.role === item.role).length > 1
    return isShared ? `${name} ${item.share} %` : name
  })
  const rest = ingredients.length - shown.length
  if (rest > 0) parts.push(`${rest} más`)
  return parts.join(' · ')
}

// Platos nuevos de la revisión: los que piden atención primero, los listos plegados y los cambiados por otro aparte.
export function NewDishesSection({ draft, catalog, onEditDish, onChange, onFocusRow, focusId = null }: NewDishesSectionProps) {
  const listed = importDishes(draft)
  const used = listed.filter((dish) => dish.replacement === null)
  const replaced = listed.filter((dish) => dish.replacement !== null)
  const review = used.filter((dish) => dishReviewReason(dish) !== null)
  const ready = used.filter((dish) => dishReviewReason(dish) === null)
  const [showReady, setShowReady] = useState(() => ready.some((dish) => dish.draft.id === focusId))
  if (listed.length === 0) return null

  const foods = allFoods(draft, catalog)
  const foodName = (id: string) => foods.find((food) => food.id === id)?.name ?? ''
  const dishName = (id: string) =>
    catalog.dishes.find((dish) => dish.id === id)?.name ?? draft.newDishes.find((dish) => dish.draft.id === id)?.draft.name ?? ''
  const readyOpen = showReady || review.length === 0

  const row = (dish: NewDish) => {
    const reason = dishReviewReason(dish)
    return (
      <Card key={dish.draft.id} className="p-0">
        <button type="button" data-review-id={dish.draft.id} className={CARD_BUTTON_CLASS} onClick={() => onEditDish(dish.draft.id)}>
          <span className="flex min-w-0 flex-1 flex-col gap-1">
            <span className="text-section line-clamp-2">{dish.draft.name}</span>
            <span className="text-label text-muted-foreground">{summarize(dish, foodName)}</span>
            {(dish.draft.batchFriendly || reason) && (
              <span className="flex flex-wrap gap-2">
                {dish.draft.batchFriendly && <Badge>Tanda</Badge>}
                {reason && <Badge variant="warning">{reason}</Badge>}
              </span>
            )}
          </span>
          <ChevronRight className="size-5 shrink-0 text-muted-foreground" strokeWidth={1.9} aria-hidden />
        </button>
      </Card>
    )
  }

  return (
    <>
      {used.length > 0 && (
        <section id={NEW_DISHES_SECTION_ID} tabIndex={-1} className="flex flex-col gap-2 outline-none">
          <h2 className="text-section">Platos nuevos ({used.length})</h2>
          {review.length > 0 && (
            <>
              <h3 className={SUBTITLE_CLASS}>Por revisar ({review.length})</h3>
              {review.map(row)}
            </>
          )}
          {ready.length > 0 && (
            <>
              {review.length > 0 && (
                <Button type="button" variant="outline" aria-expanded={readyOpen} aria-controls={READY_LIST_ID} onClick={() => setShowReady((open) => !open)}>
                  {readyToggleLabel(ready.length, readyOpen)}
                  <ChevronDown className={readyOpen ? 'rotate-180' : undefined} strokeWidth={1.9} aria-hidden />
                </Button>
              )}
              {readyOpen && (
                <div id={READY_LIST_ID} className="flex flex-col gap-2">
                  {review.length === 0 && <h3 className={SUBTITLE_CLASS}>Listos ({ready.length})</h3>}
                  {ready.map(row)}
                </div>
              )}
            </>
          )}
        </section>
      )}

      {replaced.length > 0 && (
        <section className="flex flex-col gap-2">
          <h2 className="text-section">Cambiados por otro ({replaced.length})</h2>
          {replaced.map((dish) => (
            <Card key={dish.draft.id} className="gap-0 p-0">
              <button type="button" data-review-id={dish.draft.id} className={CARD_BUTTON_CLASS} onClick={() => onEditDish(dish.draft.id)}>
                <span className="flex min-w-0 flex-1 flex-col gap-1">
                  <span className="text-section line-clamp-2">{dish.draft.name}</span>
                  <span className="text-label line-clamp-2 text-muted-foreground">Usa: {dishName(finalReplacementDishId(draft.newDishes, dish) ?? '')}</span>
                </span>
                <ChevronRight className="size-5 shrink-0 text-muted-foreground" strokeWidth={1.9} aria-hidden />
              </button>
              <div className="px-3.5 pb-3.5">
                <Button
                  type="button"
                  variant="outline"
                  className={ROW_ACTION_CLASS}
                  aria-label={`Deshacer el cambio de ${dish.draft.name}`}
                  onClick={() => {
                    onFocusRow(dish.draft.id, 'Cambio deshecho.')
                    onChange(undoOtherDish(draft, dish.draft.id))
                  }}
                >
                  Deshacer
                </Button>
              </div>
            </Card>
          ))}
        </section>
      )}
    </>
  )
}
