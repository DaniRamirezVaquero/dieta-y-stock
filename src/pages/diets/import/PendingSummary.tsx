import { Check, TriangleAlert } from 'lucide-react'
import { pendingTotal, type PendingItem, type PendingKey } from '@/lib/dietReviewSummary'
import { jumpToSection } from './jumpToSection'

// Sección a la que lleva cada píldora (los ids viven en cada sección).
export type PendingTargets = Record<PendingKey, string>

type PendingSummaryProps = { items: PendingItem[]; targets: PendingTargets }

// Encima del botón de guardar: qué falta, por secciones, y un toque lleva a cada una.
export function PendingSummary({ items, targets }: PendingSummaryProps) {
  const total = pendingTotal(items)
  if (total === 0) {
    return (
      <p className="flex items-center gap-2 px-1 text-body font-[650] text-primary">
        <Check className="size-5 shrink-0" strokeWidth={1.9} aria-hidden />
        Todo listo para guardar
      </p>
    )
  }
  return (
    <div className="flex flex-col gap-2 px-1">
      <p className="flex items-start gap-2 text-body font-[650] text-warning-foreground">
        <TriangleAlert className="mt-0.5 size-5 shrink-0" strokeWidth={1.9} aria-hidden />
        {total === 1 ? 'Te falta 1 cosa antes de guardar' : `Te faltan ${total} cosas antes de guardar`}
      </p>
      <ul className="flex flex-wrap gap-1.5">
        {items.map((item) => (
          <li key={item.key} className="max-w-full">
            <button
              type="button"
              aria-label={`Ir a: ${item.label}`}
              onClick={() => jumpToSection(targets[item.key])}
              className="inline-flex min-h-11 max-w-full items-center rounded-full bg-warning-soft px-3 text-left text-label text-warning-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-solid focus-visible:outline-ring"
            >
              <span className="break-words">{item.label}</span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  )
}
