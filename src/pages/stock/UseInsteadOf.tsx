import { Repeat } from 'lucide-react'
import { useId, useMemo, useState } from 'react'
import { FoodSearchSelect } from '@/components/FoodSearchSelect'
import { Button } from '@/components/ui/button'
import type { Food } from '@/lib/foods'
import { replaceDietFood } from '@/lib/replaceFood'
import { macrosText } from '../shopping/SwapFood'

const NONE = ''

type UseInsteadOfProps = {
  householdId: string
  food: Food
  // Alimentos de la dieta entre los que elegir (el actual se descarta aquí).
  choices: readonly Food[]
  // La dieta ya usa este alimento: el aviso lo dice y se recarga la pantalla.
  onDone: (text: string) => void | Promise<void>
}

// Fase 34 D: lo contrario de «Cambiar este alimento en la dieta» de la compra. Desde la ficha del alimento que se tiene
// en casa se elige el de la dieta al que sustituye, y el cambio se hace en toda la dieta con `replace_diet_food`.
export function UseInsteadOf({ householdId, food, choices, onDone }: UseInsteadOfProps) {
  const errorId = useId()
  const [open, setOpen] = useState(false)
  const [chosenId, setChosenId] = useState(NONE)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const others = useMemo(() => choices.filter((candidate) => candidate.id !== food.id), [choices, food.id])
  const chosen = others.find((candidate) => candidate.id === chosenId)

  function close() {
    setOpen(false)
    setChosenId(NONE)
    setError(null)
  }

  async function confirm() {
    if (!chosen || busy) return
    setBusy(true)
    setError(null)
    const { error: failed } = await replaceDietFood(householdId, chosen.id, food.id)
    if (failed) {
      setError(failed.message)
      setBusy(false)
      return
    }
    close()
    setBusy(false)
    await onDone(`${food.name} se usa en lugar de ${chosen.name} en la dieta.`)
  }

  if (!open) {
    return (
      <Button type="button" variant="ghost" className="self-start text-muted-foreground" onClick={() => setOpen(true)}>
        <Repeat className="size-5" strokeWidth={1.9} aria-hidden />
        Poner en la dieta en lugar de…
      </Button>
    )
  }

  return (
    <div className="flex flex-col gap-3 rounded-inner bg-card p-2.5" aria-busy={busy}>
      <FoodSearchSelect
        label="Usar en lugar de"
        foods={others}
        value={chosenId}
        onChange={(id) => {
          setChosenId(id)
          setError(null)
        }}
        mercadona={false}
        placeholder="Elige un alimento de la dieta"
        searchLabel="Buscar alimento"
        emptyText="No hay otros alimentos."
      />
      {chosen && (
        <div className="flex flex-col gap-2 text-body">
          <p className="tabular-nums">
            <span className="font-semibold">Ahora: {chosen.name}</span>
            <br />
            <span className="text-muted-foreground">{macrosText(chosen)} por 100 g</span>
          </p>
          <p className="tabular-nums">
            <span className="font-semibold">Después: {food.name}</span>
            <br />
            <span className="text-muted-foreground">{macrosText(food)} por 100 g</span>
          </p>
          <p className="text-label font-normal text-muted-foreground">
            Se cambia en todas las dietas y platos que usan «{chosen.name}». Las cantidades se quedan igual: en la misma unidad si «{food.name}» la tiene y, si no,
            en gramos. Lo que tengas en stock de «{chosen.name}» no se toca.
          </p>
        </div>
      )}
      {error && (
        <p id={errorId} role="alert" className="text-body text-destructive">
          {error}
        </p>
      )}
      <div className="flex gap-2">
        <Button type="button" className="flex-1" disabled={!chosen || busy} aria-describedby={error ? errorId : undefined} onClick={() => void confirm()}>
          Cambiar en la dieta
        </Button>
        <Button type="button" variant="outline" disabled={busy} onClick={close}>
          Cancelar
        </Button>
      </div>
    </div>
  )
}
