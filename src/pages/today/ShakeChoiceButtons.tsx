import { mealWithArticle, type MealType } from '@/lib/dietLabels'
import type { ShakeChoices } from '@/lib/shakeChoices'
import { cn } from '@/lib/utils'
import { doseText } from './useAdditions'

type Props = {
  choices: ShakeChoices & { swap: NonNullable<ShakeChoices['swap']> }
  meal: MealType
  // La preferencia del perfil: va primero y destacada.
  prefersSwap: boolean
  // En «Casa», de quién es el batido.
  name?: string | undefined
  disabled: boolean
  onPick: (dose: ShakeChoices['add'], replacesMeal: boolean) => void
}

// Issue 364: «Añadir · 15 g» / «Sustituir · 30 g», los dos a la vista y de un toque.
export function ShakeChoiceButtons({ choices, meal, prefersSwap, name, disabled, onPick }: Props) {
  const where = mealWithArticle(meal)
  const options = [
    { replaces: false, verb: 'Añadir', dose: choices.add, sub: `con ${where}`, label: `Añadir batido de ${doseText(choices.add.grams)}, con ${where}` },
    { replaces: true, verb: 'Sustituir', dose: choices.swap, sub: `sin ${where}`, label: `Sustituir por batido de ${doseText(choices.swap.grams)}, sin ${where}` },
  ]
  if (prefersSwap) options.reverse()
  return (
    <div role="group" aria-label={name ? `Batido de ${name}` : 'Batido'} className="flex gap-2 pt-1 pb-0.5">
      {options.map((option, index) => (
        <button
          key={option.verb}
          type="button"
          disabled={disabled}
          aria-label={option.label}
          onClick={() => onPick(option.dose, option.replaces)}
          className={cn(
            'flex min-h-14 min-w-0 flex-1 basis-0 flex-col items-center justify-center rounded-control bg-card px-2 py-1.5 text-center tabular-nums transition-transform duration-150 active:scale-[0.97] disabled:opacity-50 motion-reduce:transition-none motion-reduce:active:scale-100',
            'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-solid focus-visible:outline-ring',
            index === 0 ? 'border-2 border-primary' : 'border border-field-border',
          )}
        >
          <span className={cn('text-sm font-[650] whitespace-nowrap', index === 0 && 'text-primary')}>
            {option.verb} · {doseText(option.dose.grams)}
          </span>
          <span className="text-label font-normal break-words text-muted-foreground">{option.sub}</span>
        </button>
      ))}
    </div>
  )
}
