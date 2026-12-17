import { useState } from 'react'
import { Button } from '@/components/ui/button'
import type { MealType } from '@/lib/dietLabels'
import { undoMealConfirmation } from '@/lib/mealLogs'

type Props = {
  householdId: string
  date: string
  meal: MealType
  userId: string
  // Qué se pregunta antes de deshacer.
  question: string
  // De quién es, cuando hay más de un «Deshacer» posible.
  whose?: string
  onUndone: () => void
  onCancel: () => void
}

// La pregunta de «Deshacer» lo de una persona (se abre desde el menú «⋯»): lo suyo vuelve al stock.
export function UndoMeal({ householdId, date, meal, userId, question, whose, onUndone, onCancel }: Props) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const undo = async () => {
    setBusy(true)
    setError(null)
    const result = await undoMealConfirmation(householdId, date, meal, userId)
    setBusy(false)
    if (result.error) {
      setError(result.error.message)
      return
    }
    onUndone()
  }

  return (
    <div role="group" aria-label="Deshacer" className="flex w-full flex-col gap-2">
      <p className="text-body">{question}</p>
      <div className="flex gap-2">
        <Button type="button" variant="outline" disabled={busy} onClick={undo} className="flex-1">
          {busy ? 'Deshaciendo…' : 'Deshacer'}
          {whose && <span className="sr-only"> lo de {whose}</span>}
        </Button>
        <Button type="button" variant="outline" disabled={busy} onClick={onCancel}>
          Cancelar
        </Button>
      </div>
      {error && (
        <p role="alert" className="w-full text-body text-destructive">
          {error}
        </p>
      )}
    </div>
  )
}
