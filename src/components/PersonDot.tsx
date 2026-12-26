import { cn } from '@/lib/utils'

type PersonDotProps = {
  name: string
  person: 1 | 2
  // En listas densas (cifras por persona): el nombre a tamaño de etiqueta.
  small?: boolean
}

const DOT_COLOR = { 1: 'bg-person-1', 2: 'bg-person-2' } as const
const TEXT_COLOR = { 1: 'text-person-1', 2: 'text-person-2' } as const

// El color nunca va solo: el nombre es obligatorio (Name-Beside-Color Rule).
export function PersonDot({ name, person, small }: PersonDotProps) {
  return (
    <span className="inline-flex min-w-0 items-center gap-2">
      <span aria-hidden className={cn('size-2.5 shrink-0 rounded-full', DOT_COLOR[person])} />
      <span className={cn('min-w-0 font-[650] break-words', small ? 'text-label' : 'text-body', TEXT_COLOR[person])}>{name}</span>
    </span>
  )
}
