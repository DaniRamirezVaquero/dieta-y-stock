import { Check, Info, Loader2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import type { FoodCandidate } from '@/lib/foodSearch'
import { formatNumber } from '@/lib/nutrition'
import type { LookupState } from './useFoodMacroLookup'

type MacroLookupNoticeProps = {
  state: LookupState
  onChoose: (candidate: FoodCandidate) => void
  onUndo: () => void
  onDismiss: () => void
}

const sourceText = (candidate: FoodCandidate): string =>
  candidate.source === 'usda' ? 'la base de alimentos crudos de USDA' : `Open Food Facts («${candidate.name}»)`

const sourceLabel = (candidate: FoodCandidate): string => (candidate.source === 'usda' ? 'USDA, crudo' : 'Open Food Facts')

const macrosLine = ({ protein, carbs, fat }: FoodCandidate['macros']): string =>
  `P ${formatNumber(protein)} · H ${formatNumber(carbs)} · G ${formatNumber(fat)} g por 100 g`

function Soft({ children }: { children: string }) {
  return (
    <p className="flex items-start gap-2 text-body text-muted-foreground">
      <Info className="mt-0.5 size-5 shrink-0" strokeWidth={1.9} aria-hidden />
      <span>{children}</span>
    </p>
  )
}

// Aviso de la búsqueda automática de macros. Es una zona de estado siempre montada y visible (no `display:none` cuando
// está vacía: un lector de pantalla no anuncia lo que aparece junto con la propia región). Vacía no ocupa hueco.
export function MacroLookupNotice({ state, onChoose, onUndo, onDismiss }: MacroLookupNoticeProps) {
  return (
    <div aria-live="polite" className="flex flex-col gap-2 empty:-mb-2">
      {state.kind === 'searching' && (
        <p className="flex items-start gap-2 text-body">
          <Loader2 className="mt-0.5 size-5 shrink-0 animate-spin text-muted-foreground motion-reduce:animate-none" strokeWidth={1.9} aria-hidden />
          <span>Buscando los macros…</span>
        </p>
      )}
      {state.kind === 'applied' && (
        <>
          <p className="flex items-start gap-2 text-body">
            <Check className="mt-0.5 size-5 shrink-0 text-primary" strokeWidth={1.9} aria-hidden />
            <span>Macros por 100 g de {sourceText(state.candidate)}. Revísalos antes de guardar.</span>
          </p>
          <Button type="button" variant="ghost" className="min-h-11 self-start" onClick={onUndo}>
            Deshacer
          </Button>
        </>
      )}
      {state.kind === 'choose' && (
        <>
          <p className="text-body">Hay varios parecidos. Elige uno para rellenar los macros:</p>
          {state.candidates.map((candidate) => (
            <Button
              key={`${candidate.source}-${candidate.name}`}
              type="button"
              variant="outline"
              className="h-auto min-h-12 w-full flex-col items-stretch gap-0.5 rounded-inner py-2 text-left"
              onClick={() => onChoose(candidate)}
            >
              <span className="flex w-full items-baseline justify-between gap-3">
                <span className="min-w-0 flex-1 whitespace-normal">{candidate.name}</span>
                <span className="shrink-0 tabular-nums">{formatNumber(candidate.macros.kcal)} kcal</span>
              </span>
              <span className="text-label font-normal tabular-nums text-muted-foreground">
                {macrosLine(candidate.macros)} · {sourceLabel(candidate)}
              </span>
            </Button>
          ))}
          <Button type="button" variant="ghost" className="min-h-11 self-start" onClick={onDismiss}>
            Los escribo yo
          </Button>
        </>
      )}
      {state.kind === 'none' && <Soft>{`No hemos encontrado «${state.name}». Escríbelos tú.`}</Soft>}
      {state.kind === 'failed' && <Soft>No hemos podido buscar los macros ahora. Escríbelos tú o vuelve a intentarlo cambiando el nombre.</Soft>}
      {state.kind === 'stale' && <Soft>{`Estos macros eran de «${state.from}»: para este nombre no hemos encontrado nada. Revísalos o escríbelos tú.`}</Soft>}
    </div>
  )
}
