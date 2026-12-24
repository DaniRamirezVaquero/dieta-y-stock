import { ChevronDown } from 'lucide-react'
import { useId, useState } from 'react'
import { CheckboxRow } from '@/components/CheckboxRow'
import { Field } from '@/components/Field'
import { SelectField } from '@/components/SelectField'
import { KEEPING_LABEL, LOCATION_LABEL, options } from '@/lib/catalogLabels'
import { checkEnvase } from '@/lib/foodEnvase'
import type { FoodDraft, FoodField } from '@/lib/foods'
import { foodSettingsSummary } from '@/lib/foodSettingsSummary'
import { mainKindOptionLabel, mainKindsFor, type MainKind } from '@/lib/mainKinds'
import { portionUnitFitWarning } from '@/lib/portionUnitFit'
import { DEFAULT_STEP_G } from '@/lib/portionRounding'
import { cn } from '@/lib/utils'
import { UnitSelect } from './UnitSelect'
import { UnitsEditor } from './UnitsEditor'

const KEEPING_OPTIONS = options(KEEPING_LABEL)
const NO_PORTION_UNIT = { value: '', label: 'Ninguna' } as const
const STAYS_PUT = { value: '', label: 'Se queda donde está' } as const
const OPENED_LOCATION_OPTIONS = [STAYS_PUT, ...options(LOCATION_LABEL)]
const NO_MAIN_KIND = { value: '', label: 'Sin tipo' } as const
const NO_OPEN_UNIT = { value: '', label: 'Ninguna: el envase entero' } as const
const BY_WEIGHT = { value: '', label: 'Gramos' } as const
// Campos que viven plegados: si uno falla, el panel se abre solo para que se vea y se pueda enfocar.
const FOLDED_FIELDS: FoodField[] = ['openDays', 'thawYield', 'maxServingG', 'portionStepG', 'portionUnit', 'purchaseStepG', 'purchaseUnit', 'openUnit', 'units']

// Si se renombra o quita la unidad elegida para la ración o la compra, esa opción deja de usar unidades.
function keepUnit(current: string, units: FoodDraft['units']): string {
  return units.some((unit) => unit.name.trim() === current) ? current : ''
}

type FoodMoreSettingsProps = {
  draft: FoodDraft
  onChange: (change: Partial<FoodDraft>) => void
  invalid: (field: FoodField) => string | undefined
}

// Lo que casi nunca se toca al crear un alimento, plegado bajo «Más ajustes» con un resumen de lo que hay dentro.
// El panel sigue montado (solo oculto) para que `aria-controls` apunte a algo y los campos mantengan su estado.
export function FoodMoreSettings({ draft, onChange, invalid }: FoodMoreSettingsProps) {
  const [open, setOpen] = useState(false)
  const panelId = useId()
  const hasError = FOLDED_FIELDS.some((field) => invalid(field) !== undefined)
  const fitWarning = portionUnitFitWarning(draft)
  // Las mismas unidades que se validan: sin el envase a medias que se descarta, para marcar la fila que de verdad falla.
  const checkedUnits = checkEnvase(draft).data?.units ?? draft.units
  const expanded = open || hasError || fitWarning !== null
  // Descongelar solo cuenta si puede acabar en el congelador; lo ya marcado se enseña siempre, para poder quitarlo.
  const canThaw =
    draft.stockMode !== 'presence' &&
    (draft.location === 'freezer' ||
      draft.openedLocation === 'freezer' ||
      (draft.location !== 'pantry' && draft.keeping === 'freezes') ||
      !draft.thawNeeded ||
      (draft.thawYieldPct ?? '') !== '' ||
      invalid('thawYield') !== undefined)

  function addUnit(unit: { name: string; grams: string }, target: 'portionUnit' | 'purchaseUnit' | 'openUnit') {
    onChange({ units: [...draft.units, { key: crypto.randomUUID(), ...unit }], [target]: unit.name })
  }

  return (
    <div className="flex flex-col gap-3 border-t border-border pt-5">
      <button
        type="button"
        aria-expanded={expanded}
        aria-controls={panelId}
        onClick={() => setOpen(!expanded)}
        className="flex min-h-11 w-full items-center gap-3 rounded-control text-left outline-offset-2 focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-ring"
      >
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="text-section">Más ajustes</span>
          {!expanded && <span className="text-label font-normal text-muted-foreground">{foodSettingsSummary(draft)}</span>}
        </span>
        <ChevronDown className={cn('size-5 shrink-0 text-muted-foreground transition-transform motion-reduce:transition-none', expanded && 'rotate-180')} strokeWidth={1.9} aria-hidden />
      </button>
      <div id={panelId} hidden={!expanded} className="flex flex-col gap-5">
        <h2 className="text-section">En casa</h2>
        <SelectField
          label="Conservación"
          hint="Lo que se compra en su semana sale aparte en la lista de toda la dieta."
          options={KEEPING_OPTIONS}
          value={draft.keeping}
          onChange={(keeping) => onChange({ keeping })}
        />
        {canThaw && (
          <CheckboxRow
            label="Se usa sin descongelar"
            detail="No avisa de sacarlo del congelador (pan que se tuesta congelado)."
            checked={!draft.thawNeeded}
            onChange={(frozen) => onChange({ thawNeeded: !frozen })}
          />
        )}
        {canThaw && draft.thawNeeded && (
          <Field
            label="Rinde al descongelar (%)"
            hint="Solo si pesa más congelado (gambas, calamares, pescado): 72 = de 500 g congelados salen 360 g. Vacío: pesa igual."
            inputMode="decimal"
            autoComplete="off"
            className="tabular-nums"
            errorId={invalid('thawYield')}
            value={draft.thawYieldPct ?? ''}
            onChange={(event) => onChange({ thawYieldPct: event.target.value })}
          />
        )}
        {draft.stockMode !== 'presence' && (
          <Field
            label="Abierto dura (días)"
            hint="Vacío: no caduca al abrirse. Solo avisa de lo abierto que se estropea."
            inputMode="numeric"
            autoComplete="off"
            className="tabular-nums"
            errorId={invalid('openDays')}
            value={draft.openDays}
            onChange={(event) => onChange({ openDays: event.target.value, openDaysTouched: true })}
          />
        )}
        {draft.stockMode !== 'presence' && (
          <SelectField
            label="Abierto, va a"
            hint="Al marcar un envase abierto, pasa a ese sitio."
            options={OPENED_LOCATION_OPTIONS}
            value={draft.openedLocation}
            onChange={(openedLocation) => onChange({ openedLocation, openedLocationTouched: true })}
          />
        )}
        <div className="flex flex-col gap-3 border-t border-border pt-5">
          <h2 className="text-section">Raciones</h2>
          {(draft.category !== 'other' || draft.mainKind !== '') && (
            <SelectField
              label="Tipo de ración"
              hint="Los límites de la ración que calcula la app."
              options={[
                NO_MAIN_KIND,
                ...mainKindsFor(draft.category).map((kind) => ({ value: kind, label: mainKindOptionLabel(kind) })),
              ]}
              value={draft.mainKind}
              onChange={(mainKind: MainKind | '') => onChange({ mainKind })}
            />
          )}
          {draft.category === 'protein' && (
            <Field
              label="Máximo por ración (g)"
              hint="Solo si este alimento es distinto de su tipo. Manda sobre el tipo."
              inputMode="decimal"
              autoComplete="off"
              className="tabular-nums"
              errorId={invalid('maxServingG')}
              value={draft.maxServingG}
              onChange={(event) => onChange({ maxServingG: event.target.value })}
            />
          )}
          <UnitsEditor
            units={draft.units}
            errorId={invalid('units')}
            checked={checkedUnits}
            onChange={(units) =>
              onChange({
                units,
                portionUnit: keepUnit(draft.portionUnit, units),
                purchaseUnit: keepUnit(draft.purchaseUnit, units),
                openUnit: keepUnit(draft.openUnit ?? '', units),
              })
            }
          />
          <UnitSelect
            label="Ración en unidades enteras"
            hint="Una de las unidades caseras de arriba (huevo, lata…). Sustituye al redondeo en gramos."
            errorId={invalid('portionUnit')}
            none={NO_PORTION_UNIT}
            units={draft.units}
            value={draft.portionUnit}
            onChange={(portionUnit) => onChange({ portionUnit })}
            onAddUnit={(unit) => addUnit(unit, 'portionUnit')}
          />
          {fitWarning && (
            <p role="status" className="rounded-card bg-warning-soft px-3 py-2.5 text-body text-warning-foreground">
              {fitWarning}
            </p>
          )}
          <Field
            label="Redondear a múltiplos de (g)"
            hint={`Vacío: ${DEFAULT_STEP_G.protein} g para proteínas, ${DEFAULT_STEP_G.carb} g para el resto.`}
            inputMode="decimal"
            autoComplete="off"
            className="tabular-nums"
            disabled={draft.portionUnit !== ''}
            errorId={invalid('portionStepG')}
            value={draft.portionStepG}
            onChange={(event) => onChange({ portionStepG: event.target.value })}
          />
        </div>
        <div className="flex flex-col gap-3 border-t border-border pt-5">
          <h2 className="text-section">Se compra por</h2>
          <UnitSelect
            label="Unidad de compra"
            hint="Una lata o una bandeja cuentan como una unidad."
            errorId={invalid('purchaseUnit')}
            none={BY_WEIGHT}
            units={draft.units}
            value={draft.purchaseUnit}
            onChange={(purchaseUnit) => onChange({ purchaseUnit })}
            onAddUnit={(unit) => addUnit(unit, 'purchaseUnit')}
          />
          {draft.purchaseUnit !== '' && (
            <UnitSelect
              label="Unidad suelta dentro del envase"
              hint="La lata de un pack de 6: gastar una entera no deja el pack abierto, solo lo que quede de una empezada."
              errorId={invalid('openUnit')}
              none={NO_OPEN_UNIT}
              units={draft.units}
              value={draft.openUnit ?? ''}
              onChange={(openUnit) => onChange({ openUnit })}
              onAddUnit={(unit) => addUnit(unit, 'openUnit')}
            />
          )}
          <Field
            label="Se compra de cuánto en cuánto (g)"
            hint="Con 500, si faltan 700 g la lista pide 1 kg. Si lo dejas vacío, la app lo calcula."
            inputMode="decimal"
            autoComplete="off"
            className="tabular-nums"
            disabled={draft.purchaseUnit !== ''}
            errorId={invalid('purchaseStepG')}
            value={draft.purchaseStepG}
            onChange={(event) => onChange({ purchaseStepG: event.target.value })}
          />
        </div>
      </div>
    </div>
  )
}
