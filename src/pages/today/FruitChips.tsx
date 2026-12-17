import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'

// Mejora 45 (6, antes fase 40): qué fruta fue cuando la dieta dice solo «Fruta». Opcional: sin elegir, cuenta el genérico.
export type FruitChoices = {
  options: Array<{ foodId: string; name: string; kcal: number }>
  onPick: (foodId: string) => void
  // El buscador de siempre («Cambiar por…») para una fruta que no está entre los chips.
  onOther?: () => void
}

type Props = { choices: FruitChoices; label: string; className?: string }

// Chips de un toque con la fruta y sus kcal por pieza; primero las que hay en casa.
export function FruitChips({ choices, label, className }: Props) {
  return (
    <div role="group" aria-label={`Qué fruta fue · ${label}`} className={cn('flex flex-wrap gap-1.5 pb-1.5', className)}>
      {choices.options.map((option) => (
        <Button
          key={option.foodId}
          type="button"
          variant="outline"
          className="px-3.5"
          onClick={() => choices.onPick(option.foodId)}
        >
          {option.name}
          <span className="text-label font-normal tabular-nums text-muted-foreground">{option.kcal} kcal</span>
        </Button>
      ))}
      {choices.onOther && (
        <Button type="button" variant="outline" className="px-3.5" onClick={choices.onOther}>
          Otra…
        </Button>
      )}
    </div>
  )
}
