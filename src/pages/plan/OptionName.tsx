import { Badge } from '@/components/ui/badge'
import { broughtLabel } from '@/lib/bringMeal'
import type { DietOption } from '@/lib/diets'
import { cn } from '@/lib/utils'

// Nombre de una opción; «Propia» si se creó desde «Plan» y no es de la nutricionista, y «Del jueves» si se ha traído de
// otro día (`entering`: la etiqueta aparece cuando el plato ya está llegando).
export function OptionName({ option, entering = false }: { option: DietOption; entering?: boolean }) {
  return (
    <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
      <span className="min-w-0 text-body font-[650] break-words">{option.name}</span>
      {option.own && <Badge>Propia</Badge>}
      {option.broughtFrom && <Badge className={cn(entering && 'swap-late')}>{broughtLabel(option.broughtFrom)}</Badge>}
    </span>
  )
}
