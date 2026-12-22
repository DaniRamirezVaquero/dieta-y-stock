import { formatDecimal } from '@/lib/decimal'
import type { Macros } from '@/lib/nutrition'
import { EatenBar } from './EatenBar'

const GRAM_MACROS = ['protein', 'carbs', 'fat'] as const

const LABEL: Record<(typeof GRAM_MACROS)[number], string> = {
  protein: 'Proteína',
  carbs: 'Hidratos',
  fat: 'Grasa',
}

type Props = {
  person: 1 | 2
  eaten: Macros | null
  planned: Macros
  target: Macros
  // Día sin plan (mejora 104): sin cebreada ni «Plan: …» para el lector de pantalla.
  hidePlan?: boolean
}

// Los tres macros del día con la misma barra que las kcal. Solo informan: ningún color de aviso, ni al pasarse.
export function MacroBars({ person, eaten, planned, target, hidePlan = false }: Props) {
  return (
    <div className="flex flex-col gap-3 pt-1">
      {GRAM_MACROS.map((macro) => {
        const eatenG = eaten?.[macro] ?? 0
        return (
          <div key={macro} className="flex flex-col gap-1.5">
            <div className="flex items-baseline justify-between gap-2 text-body">
              <span>{LABEL[macro]}</span>
              <span className="tabular-nums">
                {formatDecimal(eatenG, 0)} / {formatDecimal(target[macro], 0)} g
              </span>
            </div>
            <EatenBar
              person={person}
              eaten={eatenG}
              planned={hidePlan ? 0 : planned[macro]}
              target={target[macro]}
              isProtein={macro === 'protein'}
            />
            {/* La barra no se lee: sin leyenda a la vista, lo que dibuja se dice aquí. */}
            {!hidePlan && (
              <p className="sr-only">
                Plan: {formatDecimal(planned[macro], 0)} g.
              </p>
            )}
          </div>
        )
      })}
    </div>
  )
}
