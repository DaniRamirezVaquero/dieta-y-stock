import { useState } from 'react'
import { Field } from '@/components/Field'
import { KindCards, type ItemKind } from '@/components/KindCards'
import { Button } from '@/components/ui/button'
import { HouseholdItemForm } from './HouseholdItemForm'

type ManualStepProps = {
  householdId: string
  initialName: string
  initialChoice: ItemKind | null
  quantity: number | null
  unit: string | null
  onAdded: (foodId: string, name: string) => void
  // «Un alimento»: se sigue por la pantalla de macros con el nombre escrito.
  onFood: (name: string) => void
}

// Crear a mano: primero «¿qué es?», sin ninguna elegida. Una cosa de casa se completa aquí; un alimento, en su pantalla.
export function ManualStep({ householdId, initialName, initialChoice, quantity, unit, onAdded, onFood }: ManualStepProps) {
  const [name, setName] = useState(initialName)
  const [choice, setChoice] = useState<ItemKind | null>(initialChoice)

  function choose(kind: ItemKind) {
    if (kind === 'food') return onFood(name.trim())
    setChoice(kind)
  }

  return (
    <div className="flex min-h-0 flex-col gap-3 overflow-y-auto">
      <Field label="Nombre" autoComplete="off" maxLength={80} value={name} onChange={(event) => setName(event.target.value)} />
      <div className="flex flex-col gap-1.5">
        <span className="text-label">¿Qué es?</span>
        <KindCards value={choice} onChange={choose} compact={choice !== null} />
      </div>
      {choice === 'home' ? (
        <HouseholdItemForm householdId={householdId} name={name} initialQuantity={quantity} initialUnit={unit} onAdded={onAdded} />
      ) : (
        <>
          <p className="text-label font-normal text-muted-foreground">
            Elige una para seguir. Un alimento pasa a la pantalla de macros; otra cosa de casa se añade desde aquí.
          </p>
          <Button type="button" disabled>
            Elige qué es
          </Button>
        </>
      )}
    </div>
  )
}
