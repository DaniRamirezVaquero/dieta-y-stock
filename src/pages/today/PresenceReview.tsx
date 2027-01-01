import { useRef, useState } from 'react'
import { FloatingNotice } from '@/components/FloatingNotice'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { setFoodPresence, type FoodPresence } from '@/lib/foodPresence'
import { staleText, type StaleFood } from '@/lib/presenceAge'

type PresenceReviewProps = {
  householdId: string
  stale: StaleFood[]
  presence: ReadonlyMap<string, FoodPresence>
  titleClassName: string
  onChanged: () => void
}

type ReviewNotice = { text: string; failed: boolean; undo?: () => void }

// «Pendientes»: lo «hay / no hay» que lleva demasiado sin renovarse (#280). Sigue montada sin filas para que el aviso
// con «Deshacer» no desaparezca con la última.
export function PresenceReview({ householdId, stale, presence, titleClassName, onChanged }: PresenceReviewProps) {
  const [notice, setNotice] = useState<ReviewNotice | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  // Dos toques seguidos no guardan dos veces.
  const running = useRef(false)

  async function save(foodId: string, present: boolean, done: string, undo: boolean) {
    if (running.current) return
    running.current = true
    setBusy(foodId)
    const before = presence.get(foodId)
    // Sin semana: renovar no borra lo añadido a mano a la lista.
    const { error } = await setFoodPresence(householdId, foodId, present)
    running.current = false
    setBusy(null)
    if (error) return setNotice({ text: error.message, failed: true })
    setNotice({
      text: done,
      failed: false,
      undo: undo
        ? () => {
            setNotice(null)
            void setFoodPresence(householdId, foodId, true, before?.listWeek ?? null, before?.changedAt ?? null).then((result) => {
              if (result.error) setNotice({ text: result.error.message, failed: true })
              onChanged()
            })
          }
        : undefined,
    })
    onChanged()
  }

  return (
    <>
      {stale.length > 0 && (
        <section className="flex flex-col gap-1.5" aria-labelledby="pending-review">
          <h2 id="pending-review" className={titleClassName}>
            Revisar en casa
          </h2>
          <Card className="gap-0 py-1">
            <ul className="flex flex-col">
              {stale.map(({ food, days }) => (
                <li key={food.id} className="flex flex-col border-t border-border py-2 first:border-t-0">
                  <span className="text-body break-words">{food.name}</span>
                  <span className="text-label font-normal text-muted-foreground">{staleText(days)}</span>
                  <div className="flex flex-wrap justify-end gap-1">
                    <Button type="button" variant="ghost" className="min-h-11" disabled={busy !== null} aria-label={`Sigue habiendo: ${food.name}`} onClick={() => void save(food.id, true, `${food.name}: sigue habiendo.`, true)}>
                      Sigue habiendo
                    </Button>
                    <Button type="button" variant="ghost" className="min-h-11" disabled={busy !== null} aria-label={`No queda: ${food.name}`} onClick={() => void save(food.id, false, `${food.name}: apuntado que no queda.`, true)}>
                      No queda
                    </Button>
                  </div>
                </li>
              ))}
            </ul>
          </Card>
        </section>
      )}
      {/* Solo con algo que decir: vacío ocuparía hueco en la columna. */}
      {notice && (
        <FloatingNotice message={notice.failed ? null : notice.text} onUndo={notice.undo} onDismiss={() => setNotice(null)}>
          {notice.failed && (
            <p role="alert" className="rounded-card bg-card p-3 text-body text-destructive shadow-flotante dark:ring-1 dark:ring-border">
              {notice.text}
            </p>
          )}
        </FloatingNotice>
      )}
    </>
  )
}
