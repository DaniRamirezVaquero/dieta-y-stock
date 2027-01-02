import { Check, ChevronDown, ChevronRight, TriangleAlert } from 'lucide-react'
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import type { Catalog, ImportDraft, NewFood } from '@/lib/dietImport'
import { finalReplacementId, foodsNeedingData, importFoods, undoOtherFood, useOtherFood as switchToOtherFood } from '@/lib/dietProblems'
import { isBlankMacros } from '@/lib/foodData'
import { macrosLine } from '@/lib/foodMacros'
import { similarFoods } from '@/lib/foodNames'
import { FoodDataCard } from './FoodDataCard'
import { FOOD_ROW_CLASS, readyToggleLabel, ROW_ACTION_CLASS, SUBTITLE_CLASS } from './rowStyles'
import { isFoodDataCardVisible, type FoodDataCardState } from './useFoodDataCard'

export const NEW_FOODS_SECTION_ID = 'diet-new-foods'
const READY_LIST_ID = `${NEW_FOODS_SECTION_ID}-ready`

type NewFoodsSectionProps = {
  draft: ImportDraft
  catalog: Catalog
  onEditFood: (id: string) => void
  onChange: (draft: ImportDraft) => void
  // Pide llevar el foco a la fila de un alimento tras un cambio de «Usar»/«Deshacer» (con aviso opcional).
  onFocusRow?: (id: string, message?: string) => void
  // «Completar los datos»: su estado vive en la página para sobrevivir a abrir un editor.
  foodData: FoodDataCardState
}

// La fila abre la ficha; la acción (si la hay) va debajo, dentro de la misma tarjeta pero fuera del botón de la fila.
function FoodRow({ food, onEdit, children, action }: { food: NewFood; onEdit: () => void; children?: ReactNode; action?: ReactNode }) {
  return (
    <Card className="gap-0 p-0">
      <button type="button" data-review-id={food.id} className={FOOD_ROW_CLASS} onClick={onEdit}>
        <span className="flex min-w-0 flex-1 flex-col gap-1">
          <span className="text-section line-clamp-2">{food.name}</span>
          {children}
        </span>
        <ChevronRight className="size-5 shrink-0 text-muted-foreground" strokeWidth={1.9} aria-hidden />
      </button>
      {action && <div className="px-3.5 pb-3.5">{action}</div>}
    </Card>
  )
}

// Alimentos nuevos de la revisión: los que piden atención primero, los listos plegados y los cambiados por otro aparte.
export function NewFoodsSection({ draft, catalog, onEditFood, onChange, onFocusRow, foodData }: NewFoodsSectionProps) {
  const [showReady, setShowReady] = useState(false)
  const [accepted, setAccepted] = useState('')
  const reviewRequested = useRef(false)

  // «Revisar los alimentos»: abre los listos (donde acaban los rellenados) y enfoca el primero propuesto.
  useEffect(() => {
    if (!reviewRequested.current) return
    reviewRequested.current = false
    const rows = [...document.querySelectorAll<HTMLElement>('[data-review-id]')]
    const row = rows.find((candidate) => foodData.proposed.has(candidate.dataset.reviewId ?? ''))
    row?.scrollIntoView({ block: 'center' })
    row?.focus({ preventScroll: true })
  })

  // Una vez por cambio de alimentos: con 70 nuevos y un catálogo de cientos serían miles de comparaciones por pintado.
  const similar = useMemo(() => {
    const candidates = [...catalog.foods, ...draft.newFoods.filter((food) => food.replacement === null)]
    return new Map(
      draft.newFoods.map((food) => [food.id, similarFoods(food.name, candidates.filter((other) => other.id !== food.id))]),
    )
  }, [catalog.foods, draft.newFoods])

  const listed = importFoods(draft)
  // La tarjeta también completa unidades de alimentos del catálogo: sale aunque no haya ninguno nuevo.
  const cardVisible = isFoodDataCardVisible(draft, catalog, foodData)
  if (listed.length === 0 && !cardVisible) return null
  const pending = new Set(foodsNeedingData(draft).map((food) => food.id))
  // La tarjeta es el único aviso de datos que faltan, con su acción; el aviso de la sección sale solo sin ella.
  const active = listed.filter((food) => food.replacement === null)
  const replaced = listed.filter((food) => food.replacement !== null)
  const review = active.filter((food) => pending.has(food.id) || (similar.get(food.id)?.length ?? 0) > 0)
  const ready = active.filter((food) => !review.includes(food))
  const readyOpen = showReady || review.length === 0
  // Los propuestos que siguen en la lista (un alimento cambiado por otro ya no cuenta).
  const acceptable = active.filter((food) => foodData.proposed.has(food.id))
  const handleAccept = () => {
    setAccepted(`Aceptados ${acceptable.length === 1 ? '1 alimento propuesto' : `${acceptable.length} alimentos propuestos`}.`)
    foodData.accept()
    document.getElementById(NEW_FOODS_SECTION_ID)?.focus({ preventScroll: true })
  }
  const nameOf = (id: string) =>
    catalog.foods.find((food) => food.id === id)?.name ?? draft.newFoods.find((food) => food.id === id)?.name ?? ''

  return (
    <section id={NEW_FOODS_SECTION_ID} tabIndex={-1} className="flex flex-col gap-2 outline-none">
      {listed.length > 0 && <h2 className="text-section">Alimentos nuevos ({active.length})</h2>}
      <FoodDataCard
        draft={draft}
        catalog={catalog}
        card={foodData}
        onReview={() => {
          reviewRequested.current = true
          setShowReady(true)
        }}
      />
      {acceptable.length > 0 && (
        <Button type="button" variant="tinted" onClick={handleAccept}>
          <Check strokeWidth={1.9} aria-hidden />
          Aceptar los propuestos ({acceptable.length})
        </Button>
      )}
      {accepted !== '' && (
        <p role="status" className="sr-only">
          {accepted}
        </p>
      )}
      {pending.size > 0 && !cardVisible && (
        <p role="status" className="flex items-start gap-2 rounded-inner bg-warning-soft p-3 text-body text-warning-foreground">
          <TriangleAlert className="mt-0.5 size-5 shrink-0" strokeWidth={1.9} aria-hidden />
          <span>
            <strong>{pending.size} sin datos.</strong> Complétalos o usa uno que ya tengas.
          </span>
        </p>
      )}

      {review.length > 0 && (
        <>
          <h3 className={SUBTITLE_CLASS}>Por revisar ({review.length})</h3>
          {review.map((food) => {
            const first = similar.get(food.id)?.[0]
            const blank = isBlankMacros(food)
            return (
              <FoodRow
                key={food.id}
                food={food}
                onEdit={() => onEditFood(food.id)}
                action={
                  first && (
                    <Button
                      type="button"
                      variant="outline"
                      className={ROW_ACTION_CLASS}
                      aria-label={`Usar ${first.name} en lugar de ${food.name}`}
                      onClick={() => {
                        onFocusRow?.(food.id)
                        onChange(switchToOtherFood(draft, food.id, first.id, catalog))
                      }}
                    >
                      Usar {first.name}
                    </Button>
                  )
                }
              >
                <span className="text-label text-muted-foreground tabular-nums">{blank ? 'Sin datos' : macrosLine(food)}</span>
                {((pending.has(food.id) && !blank) || foodData.proposed.has(food.id)) && (
                  <span className="flex flex-wrap gap-2">
                    {pending.has(food.id) && !blank && <Badge variant="warning">Revisa los datos</Badge>}
                    {foodData.proposed.has(food.id) && <Badge>Propuesto</Badge>}
                  </span>
                )}
              </FoodRow>
            )
          })}
        </>
      )}

      {ready.length > 0 && (
        <>
          {review.length > 0 && (
            <Button
              type="button"
              variant="outline"
              aria-expanded={readyOpen}
              aria-controls={READY_LIST_ID}
              onClick={() => setShowReady((open) => !open)}
            >
              {readyToggleLabel(ready.length, readyOpen)}
              <ChevronDown className={readyOpen ? 'rotate-180' : undefined} strokeWidth={1.9} aria-hidden />
            </Button>
          )}
          {readyOpen && (
            <div id={READY_LIST_ID} className="flex flex-col gap-2">
              {review.length === 0 && <h3 className={SUBTITLE_CLASS}>Listos ({ready.length})</h3>}
              {ready.map((food) => (
                <FoodRow key={food.id} food={food} onEdit={() => onEditFood(food.id)}>
                  <span className="text-label text-muted-foreground tabular-nums">{macrosLine(food)}</span>
                  {foodData.proposed.has(food.id) && (
                    <span className="flex flex-wrap gap-2">
                      <Badge>Propuesto</Badge>
                    </span>
                  )}
                </FoodRow>
              ))}
            </div>
          )}
        </>
      )}

      {replaced.length > 0 && (
        <>
          <h3 className={SUBTITLE_CLASS}>Usan otro alimento ({replaced.length})</h3>
          {replaced.map((food) => (
            <FoodRow
              key={food.id}
              food={food}
              onEdit={() => onEditFood(food.id)}
              action={
                <Button
                  type="button"
                  variant="outline"
                  className={ROW_ACTION_CLASS}
                  aria-label={`Deshacer el cambio de ${food.name}`}
                  onClick={() => {
                    onFocusRow?.(food.id, 'Cambio deshecho.')
                    onChange(undoOtherFood(draft, food.id, catalog))
                  }}
                >
                  Deshacer
                </Button>
              }
            >
              <span className="text-label line-clamp-2">Usa: {nameOf(finalReplacementId(draft.newFoods, food) ?? '')}</span>
            </FoodRow>
          ))}
        </>
      )}
    </section>
  )
}
