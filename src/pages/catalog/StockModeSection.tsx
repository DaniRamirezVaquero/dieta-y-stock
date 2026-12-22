import { Package } from 'lucide-react'
import { useId } from 'react'
import { ChoiceInput } from '@/components/ChoiceInput'
import { Field } from '@/components/Field'
import { Card } from '@/components/ui/card'
import { STOCK_MODE_DETAIL, STOCK_MODE_LABEL, type FoodStockMode } from '@/lib/catalogLabels'
import { envaseChange, envaseLine, envaseUnit } from '@/lib/foodEnvase'
import type { FoodDraft, FoodField } from '@/lib/foods'
import { stockProposalNote } from '@/lib/stockProposalNote'
import { cn } from '@/lib/utils'

const MODES = Object.keys(STOCK_MODE_LABEL) as FoodStockMode[]

type StockModeSectionProps = {
  draft: FoodDraft
  onChange: (change: Partial<FoodDraft>) => void
  invalid: (field: FoodField) => string | undefined
}

function Choice({ title, detail, ...input }: { title: string; detail: string } & Parameters<typeof ChoiceInput>[0]) {
  const id = useId()
  return (
    <label className="flex min-h-12 cursor-pointer items-start gap-3 py-2.5">
      <ChoiceInput aria-labelledby={`${id}-name`} aria-describedby={`${id}-detail`} {...input} />
      <span className="flex min-w-0 flex-col gap-0.5">
        <span id={`${id}-name`} className="text-body font-[650]">
          {title}
        </span>
        <span id={`${id}-detail`} className="text-label font-normal text-muted-foreground">
          {detail}
        </span>
      </span>
    </label>
  )
}

function Envase({ draft, onChange, invalid }: StockModeSectionProps) {
  const line = envaseLine(draft)
  const hintId = useId()
  if (line) {
    return (
      <p className="flex items-start gap-2 text-body tabular-nums">
        <Package className="mt-0.5 size-5 shrink-0 text-muted-foreground" strokeWidth={1.9} aria-hidden />
        <span>{line}</span>
      </p>
    )
  }
  const unit = envaseUnit(draft)
  return (
    <div role="group" aria-labelledby={hintId} className="flex flex-col gap-2">
      <p id={hintId} className="text-body">
        Para poder contarlos, dinos cómo es un envase.
      </p>
      <div className="grid grid-cols-[minmax(0,1fr)_6rem] gap-2">
        <Field
          label="Se llama"
          placeholder="bote"
          maxLength={30}
          autoComplete="off"
          errorId={invalid('packName')}
          value={unit?.name ?? ''}
          onChange={(event) => onChange(envaseChange(draft, { name: event.target.value }))}
        />
        <Field
          label="Trae (g)"
          placeholder="300"
          inputMode="decimal"
          autoComplete="off"
          className="tabular-nums"
          errorId={invalid('packGrams')}
          value={unit?.grams ?? ''}
          onChange={(event) => onChange(envaseChange(draft, { grams: event.target.value }))}
        />
      </div>
    </div>
  )
}

// «Cómo se gasta», siempre a la vista: «Básico de despensa» encima y, si no lo es, los tres modos.
export function StockModeSection({ draft, onChange, invalid }: StockModeSectionProps) {
  const group = useId()
  const note = stockProposalNote(draft)
  return (
    <fieldset className="flex min-w-0 flex-col gap-2">
      <legend className="mb-1 text-section">Cómo se gasta</legend>
      <Choice
        type="checkbox"
        title="Básico de despensa"
        detail="Aceite, sal, especias. Ni entra en la compra ni se resta."
        checked={draft.isStaple}
        onChange={(event) => onChange({ isStaple: event.target.checked, isStapleTouched: true })}
      />
      {!draft.isStaple && (
        <Card className="gap-1 p-1">
          {MODES.map((mode) => (
            <div key={mode} className={cn('rounded-control px-2.5', draft.stockMode === mode && 'bg-secondary')}>
              <Choice
                type="radio"
                name={group}
                title={STOCK_MODE_LABEL[mode]}
                detail={STOCK_MODE_DETAIL[mode]}
                checked={draft.stockMode === mode}
                onChange={() => onChange({ stockMode: mode, stockModeTouched: true })}
              />
              {mode === 'by_pack' && draft.stockMode === 'by_pack' && (
                <div className="pb-3 pl-[34px]">
                  <Envase draft={draft} onChange={onChange} invalid={invalid} />
                </div>
              )}
            </div>
          ))}
        </Card>
      )}
      {note && <p className="text-label font-normal text-muted-foreground">{note}</p>}
    </fieldset>
  )
}
