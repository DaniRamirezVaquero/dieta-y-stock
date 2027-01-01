import type { ReactNode, Ref } from 'react'

export type RowFact = { label: string; value: string }

type RowDetailsProps = { id: string; name: string; facts: readonly RowFact[]; ref: Ref<HTMLDivElement>; children?: ReactNode }

// Lo de un producto, bajo su fila: sus datos (la etiqueta a la izquierda y el valor a la derecha, uno por línea) y,
// debajo, lo que se cambia de él.
export function RowDetails({ id, name, facts, ref, children }: RowDetailsProps) {
  return (
    <div id={id} ref={ref} data-panel-box tabIndex={-1} role="group" aria-label={`Detalles de ${name}`} className="mb-2 flex flex-col gap-3 rounded-inner bg-secondary p-3 [&>*]:shrink-0">
      {facts.length > 0 && (
        <dl className="grid grid-cols-[auto_minmax(0,1fr)] items-baseline gap-x-4 gap-y-1.5 not-last:border-b not-last:border-border not-last:pb-3">
          {facts.map((fact) => (
            <div key={fact.label} className="contents">
              <dt className="text-label text-muted-foreground">{fact.label}</dt>
              <dd className="text-right text-body font-[650] break-words tabular-nums">{fact.value}</dd>
            </div>
          ))}
        </dl>
      )}
      {children}
    </div>
  )
}
