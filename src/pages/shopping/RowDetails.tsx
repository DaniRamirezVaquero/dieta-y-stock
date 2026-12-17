import type { Ref } from 'react'

export type RowFact = { label: string; value: string }

type RowDetailsProps = { id: string; name: string; facts: readonly RowFact[]; ref: Ref<HTMLDivElement> }

// Los datos de un producto, bajo su fila: la etiqueta a la izquierda y el valor a la derecha, uno por línea.
export function RowDetails({ id, name, facts, ref }: RowDetailsProps) {
  return (
    <div id={id} ref={ref} tabIndex={-1} role="group" aria-label={`Detalles de ${name}`} className="mb-2 rounded-inner bg-secondary p-3">
      <dl className="grid grid-cols-[auto_minmax(0,1fr)] items-baseline gap-x-4 gap-y-1.5">
        {facts.map((fact) => (
          <div key={fact.label} className="contents">
            <dt className="text-label text-muted-foreground">{fact.label}</dt>
            <dd className="text-right text-body font-[650] break-words tabular-nums">{fact.value}</dd>
          </div>
        ))}
      </dl>
    </div>
  )
}
