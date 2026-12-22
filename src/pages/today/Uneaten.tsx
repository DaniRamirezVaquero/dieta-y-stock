import { Badge } from '@/components/ui/badge'
import type { UneatenMark } from '@/lib/mealConfirmationText'
import { STATUS_ICON } from './choiceIcons'

export const UNEATEN_LABEL = { away: 'Fuera', unrecorded: 'Sin registrar', skipped: 'Saltada' } as const

// Solo la palabra: el icono ya lo pone el sello (un estado, un icono y una palabra, cada uno una vez).
export function UneatenBadge({ kind, className }: { kind: UneatenMark['kind']; className?: string }) {
  return <Badge className={className}>{UNEATEN_LABEL[kind]}</Badge>
}

// «Fuera», «Sin registrar» o «Saltada» y a quiénes afecta, bajo el plato.
export function UneatenLine({ kind, text }: UneatenMark) {
  return (
    <span className="mt-1 flex flex-wrap items-center gap-x-1.5 gap-y-1 text-[13px] leading-snug font-normal">
      <UneatenBadge kind={kind} className="bg-card" />
      <span className="text-muted-foreground">{text}</span>
    </span>
  )
}

// El sello neutro de 36 px: el mismo icono que al confirmar.
export function UneatenSeal({ kind }: { kind: UneatenMark['kind'] }) {
  const Icon = STATUS_ICON[kind]
  return (
    <span data-seal={kind} className="flex size-9 shrink-0 items-center justify-center self-start rounded-full bg-card text-muted-foreground ring-[1.5px] ring-border ring-inset">
      <Icon className="size-5" strokeWidth={1.9} aria-hidden />
    </span>
  )
}
