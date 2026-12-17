import { Repeat } from 'lucide-react'
import { useId, useMemo, useState } from 'react'
import { FoodSearchSelect } from '@/components/FoodSearchSelect'
import { Button } from '@/components/ui/button'
import type { Food } from '@/lib/foods'
import { formatNumber } from '@/lib/nutrition'
import type { OnCreateFood } from './useShoppingNewFood'

const NONE = ''

export const macrosText = (food: Food) =>
  `${formatNumber(food.kcal, 0)} kcal · proteína ${formatNumber(food.protein)} g · hidratos ${formatNumber(food.carbs)} g · grasa ${formatNumber(food.fat)} g`

type SwapFoodProps = {
  food: Food
  // Alimentos de la casa entre los que elegir (el actual se descarta aquí).
  choices: readonly Food[]
  // Cambia el alimento en la dieta; devuelve el mensaje de error o null si ha ido bien.
  onSwap: (to: Food) => Promise<string | null>
  // Sin él (desde Stock) solo se elige entre los alimentos que ya hay.
  onCreateFood?: OnCreateFood
}

// «No es este alimento»: cambia un alimento por otro en toda la dieta (la importación pudo equivocarse). Pide
// confirmación enseñando los macros de los dos, porque cambia lo que cuenta la dieta.
export function SwapFood({ food, choices, onSwap, onCreateFood }: SwapFoodProps) {
  const errorId = useId()
  const [open, setOpen] = useState(false)
  const [chosenId, setChosenId] = useState(NONE)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const others = useMemo(() => choices.filter((candidate) => candidate.id !== food.id), [choices, food.id])
  const chosen = choices.find((candidate) => candidate.id === chosenId)

  async function confirm() {
    if (!chosen || busy) return
    setBusy(true)
    setError(null)
    const message = await onSwap(chosen)
    // Si ha ido bien, la fila suele cambiar de alimento y este panel se va con ella.
    setError(message)
    setBusy(false)
  }

  function choose(id: string) {
    setChosenId(id)
    setError(null)
  }

  if (!open) {
    return (
      <Button type="button" variant="ghost" className="self-start" onClick={() => setOpen(true)}>
        <Repeat className="size-5" strokeWidth={1.9} aria-hidden />
        Cambiar este alimento en la dieta
      </Button>
    )
  }

  return (
    <div className="flex flex-col gap-3 rounded-inner bg-card p-2.5" aria-busy={busy}>
      <FoodSearchSelect
        label="Cambiar por"
        foods={others}
        alsoLinked={[food]}
        value={chosenId}
        onChange={choose}
        onCreate={onCreateFood && ((prefill) => onCreateFood(prefill, (created) => choose(created.id)))}
        placeholder="Elige un alimento"
        searchLabel="Buscar alimento"
        emptyText="No hay otros alimentos."
      />
      {chosen && (
        <div className="flex flex-col gap-2 text-body">
          <p className="tabular-nums">
            <span className="font-semibold">Ahora: {food.name}</span>
            <br />
            <span className="text-muted-foreground">{macrosText(food)} por 100 g</span>
          </p>
          <p className="tabular-nums">
            <span className="font-semibold">Después: {chosen.name}</span>
            <br />
            <span className="text-muted-foreground">{macrosText(chosen)} por 100 g</span>
          </p>
          <p className="text-label font-normal text-muted-foreground">
            Se cambia en todas las dietas y platos que lo usan. Las cantidades se quedan igual: en la misma unidad si «
            {chosen.name}» la tiene y, si no, en gramos. Lo que tengas en stock de «{food.name}» no se toca.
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
        <Button
          type="button"
          variant="outline"
          disabled={busy}
          onClick={() => {
            setOpen(false)
            setChosenId(NONE)
            setError(null)
          }}
        >
          Cancelar
        </Button>
      </div>
    </div>
  )
}
