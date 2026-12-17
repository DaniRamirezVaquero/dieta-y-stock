import { Badge } from '@/components/ui/badge'
import type { DietOption } from '@/lib/diets'

// Nombre de una opción; «Propia» si se creó desde «Plan» y no es de la nutricionista.
export function OptionName({ option }: { option: DietOption }) {
  return (
    <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
      <span className="text-body font-[650] break-words">{option.name}</span>
      {option.own && <Badge>Propia</Badge>}
    </span>
  )
}
