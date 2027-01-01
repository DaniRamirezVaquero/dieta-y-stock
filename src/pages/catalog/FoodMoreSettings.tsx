import { useState, type ReactNode } from 'react'
import { CheckboxRow } from '@/components/CheckboxRow'
import { Field } from '@/components/Field'
import { Segmented } from '@/components/Segmented'
import { SelectField } from '@/components/SelectField'
import { LOCATION_LABEL, options } from '@/lib/catalogLabels'
import { checkEnvase } from '@/lib/foodEnvase'
import type { FoodDraft, FoodField } from '@/lib/foods'
import { foodSettingsSummary, KEEPING_SHORT, openExpires, opensPack, shownKeeping, type FoodSettingsGroup } from '@/lib/foodSettingsSummary'
import { mainKindOptionLabel, mainKindsFor, type MainKind } from '@/lib/mainKinds'
import { portionUnitFitWarning } from '@/lib/portionUnitFit'
import { DEFAULT_STEP_G } from '@/lib/portionRounding'
import { FoldGroup } from './FoldGroup'
import { OpenExpiryField } from './OpenExpiryField'
import { UnitsEditor } from './UnitsEditor'

const KEEPING_HINT: Record<FoodDraft['keeping'], string> = {
  keeps: 'Se compra de una vez para toda la dieta.',
  weekly: 'Fresco: se compra la semana en que se come.',
  freezes: 'Si no se come hoy ni mañana, proponemos guardarlo en el congelador.',
}
const OPENED_LOCATION_OPTIONS = [{ value: '', label: 'No se mueve' } as const, ...options(LOCATION_LABEL)]
const NO_MAIN_KIND = { value: '', label: 'Sin tipo' } as const
const BY_GRAMS = { value: '', label: 'Gramos' } as const
const NO_OPEN_UNIT = { value: '', label: 'Ninguna: el envase entero' } as const
// Campos de cada grupo: si uno falla, su grupo se abre solo para que se vea y se pueda enfocar.
const GROUP_FIELDS: Record<FoodSettingsGroup, FoodField[]> = {
  keep: ['thawYield'],
  open: ['openDays'],
  units: ['units'],
  portion: ['maxServingG', 'portionStepG', 'portionUnit'],
  purchase: ['purchaseStepG', 'purchaseUnit', 'openUnit', 'restockAt', 'restockQty'],
}

// Si se renombra o quita la unidad elegida para la ración o la compra, esa opción deja de usar unidades.
function keepUnit(current: string, units: FoodDraft['units']): string {
  return units.some((unit) => unit.name.trim() === current) ? current : ''
}

type FoodMoreSettingsProps = {
  draft: FoodDraft
  onChange: (change: Partial<FoodDraft>) => void
  invalid: (field: FoodField) => string | undefined
  // Un grupo más al final («Quién no lo come»).
  extra?: ReactNode
}

// Lo que casi nunca se toca al crear un alimento, en cinco grupos plegables con un resumen de lo que hay dentro.
// Al crear vienen abiertos «Conservar» y «Al abrirlo»; al editar, todos cerrados.
export function FoodMoreSettings({ draft, onChange, invalid, extra }: FoodMoreSettingsProps) {
  const [opened, setOpened] = useState<Partial<Record<FoodSettingsGroup, boolean>>>(() =>
    draft.id === undefined ? { keep: true, open: true } : {},
  )
  const fitWarning = portionUnitFitWarning(draft)
  const summary = foodSettingsSummary(draft)
  const presence = draft.stockMode === 'presence'
  const opens = opensPack(draft)
  // Las mismas unidades que se validan: sin el envase a medias que se descarta, para marcar la fila que de verdad falla.
  const checkedUnits = checkEnvase(draft).data?.units ?? draft.units
  // Descongelar solo cuenta si puede acabar en el congelador; lo ya marcado se enseña siempre, para poder quitarlo.
  const canThaw =
    !presence &&
    (draft.location === 'freezer' ||
      draft.openedLocation === 'freezer' ||
      (draft.location !== 'pantry' && draft.keeping === 'freezes') ||
      !draft.thawNeeded ||
      (draft.thawYieldPct ?? '') !== '' ||
      invalid('thawYield') !== undefined)
  const keeping = shownKeeping(draft)
  const keepingOptions = (['keeps', 'weekly', 'freezes'] as const)
    .filter((value) => value !== 'freezes' || draft.location !== 'pantry')
    .map((value) => ({ value, label: KEEPING_SHORT[value] }))
  const unitOptions = draft.units
    .map((unit) => unit.name.trim())
    .filter((name) => name !== '')
    .map((name) => ({ value: name, label: name }))

  function group(id: FoodSettingsGroup, title: string) {
    const open =
      opened[id] === true ||
      GROUP_FIELDS[id].some((field) => invalid(field) !== undefined) ||
      (id === 'portion' && fitWarning !== null)
    return { title, summary: summary[id], open, onToggle: () => setOpened((current) => ({ ...current, [id]: !open })) }
  }

  return (
    <div className="flex flex-col border-t border-border pt-5">
      <h2 className="text-section">Más ajustes</h2>
      <FoldGroup {...group('keep', 'Conservar')} {...(presence && invalid('openDays') ? { open: true } : {})}>
        {presence && (
          <Field
            label="Dura en casa (días)"
            hint="Pasados sin comprar más, avisa de revisarlo. Vacío: no avisa."
            inputMode="numeric"
            autoComplete="off"
            maxLength={3}
            className="tabular-nums"
            errorId={invalid('openDays')}
            value={draft.openDays}
            onChange={(event) => onChange({ openDays: event.target.value, openDaysTouched: true })}
          />
        )}
        <div className="flex flex-col gap-1.5">
          <Segmented label="Conservación" showLabel options={keepingOptions} value={keeping} onChange={(value) => onChange({ keeping: value })} />
          <p aria-live="polite" className="text-label font-normal text-muted-foreground">
            {KEEPING_HINT[keeping]}
          </p>
        </div>
        {canThaw && (
          <CheckboxRow
            label="Se usa sin descongelar"
            detail="No avisa de sacarlo del congelador."
            checked={!draft.thawNeeded}
            onChange={(frozen) => onChange({ thawNeeded: !frozen })}
          />
        )}
        {canThaw && draft.thawNeeded && (
          <Field
            label="Rinde al descongelar (%)"
            hint="Solo si pesa más congelado. Vacío: pesa igual."
            placeholder="100"
            inputMode="decimal"
            autoComplete="off"
            className="tabular-nums"
            errorId={invalid('thawYield')}
            value={draft.thawYieldPct ?? ''}
            onChange={(event) => onChange({ thawYieldPct: event.target.value })}
          />
        )}
      </FoldGroup>
      {!presence && (
        <FoldGroup {...group('open', 'Al abrirlo')} alert={opens && openExpires(draft) && draft.openDays.trim() === ''}>
          <CheckboxRow
            label="Es un envase que se abre"
            detail="Sin marcar, se gasta sin quedar nunca como abierto."
            checked={opens}
            onChange={(next) =>
              onChange(
                next
                  ? { opens: true }
                  : { opens: false, openDays: '', openExpires: false, openDaysTouched: true, openedLocation: '', openedLocationTouched: true },
              )
            }
          />
          {opens && (
            <>
              {/* Tocar la caducidad fija la marca: sin ella, quitar los días haría desaparecer este grupo bajo el dedo. */}
              <OpenExpiryField draft={draft} onChange={(change) => onChange({ opens: true, ...change })} errorId={invalid('openDays')} />
              <Segmented
                label="Al abrirlo, pasa a"
                showLabel
                twoColumns
                options={OPENED_LOCATION_OPTIONS}
                value={draft.openedLocation}
                onChange={(openedLocation) => onChange({ openedLocation, openedLocationTouched: true })}
              />
            </>
          )}
        </FoldGroup>
      )}
      <FoldGroup {...group('units', 'Unidades')}>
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
      </FoldGroup>
      <FoldGroup {...group('portion', 'Ración')}>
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
        <SelectField
          label="Se sirve en"
          hint="Con una unidad, la ración sale en piezas enteras."
          errorId={invalid('portionUnit')}
          options={[BY_GRAMS, ...unitOptions]}
          value={draft.portionUnit}
          onChange={(portionUnit) => onChange({ portionUnit })}
        />
        {fitWarning && (
          <p role="status" className="rounded-card bg-warning-soft px-3 py-2.5 text-body text-warning-foreground">
            {fitWarning}
          </p>
        )}
        {draft.portionUnit === '' && (
          <Field
            label="Redondear a múltiplos de (g)"
            hint={`Vacío: ${DEFAULT_STEP_G[draft.category]} g.`}
            placeholder={String(DEFAULT_STEP_G[draft.category])}
            inputMode="decimal"
            autoComplete="off"
            className="tabular-nums"
            errorId={invalid('portionStepG')}
            value={draft.portionStepG}
            onChange={(event) => onChange({ portionStepG: event.target.value })}
          />
        )}
      </FoldGroup>
      <FoldGroup {...group('purchase', 'Compra')}>
        <SelectField
          label="Se compra por"
          hint="Un pack, una lata o una bandeja cuentan como una unidad."
          errorId={invalid('purchaseUnit')}
          options={[BY_GRAMS, ...unitOptions]}
          value={draft.purchaseUnit}
          onChange={(purchaseUnit) => onChange({ purchaseUnit })}
        />
        {draft.purchaseUnit !== '' && (
          <SelectField
            label="Dentro vienen sueltas"
            hint="Gastar una lata entera no deja el pack abierto."
            errorId={invalid('openUnit')}
            options={[NO_OPEN_UNIT, ...unitOptions]}
            value={draft.openUnit ?? ''}
            onChange={(openUnit) => onChange({ openUnit })}
          />
        )}
        {draft.purchaseUnit === '' && (
          <Field
            label="Se compra de cuánto en cuánto (g)"
            hint="Con 500, si faltan 700 g la lista pide 1 kg. Vacío: lo calcula la app."
            inputMode="decimal"
            autoComplete="off"
            className="tabular-nums"
            errorId={invalid('purchaseStepG')}
            value={draft.purchaseStepG}
            onChange={(event) => onChange({ purchaseStepG: event.target.value })}
          />
        )}
        {draft.stockMode === 'by_pack' && (
          <>
            <Field
              label="Pedir cuando queden (envases)"
              hint="Con 1, la compra lo pide al quedar uno o menos, aunque el plan no lo necesite. Vacío: no avisa."
              inputMode="numeric"
              autoComplete="off"
              className="tabular-nums"
              errorId={invalid('restockAt')}
              value={draft.restockAt ?? ''}
              onChange={(event) => onChange({ restockAt: event.target.value })}
            />
            {(draft.restockAt ?? '').trim() !== '' && (
              <Field
                label="Cuántos envases pedir"
                placeholder="1"
                inputMode="numeric"
                autoComplete="off"
                className="tabular-nums"
                errorId={invalid('restockQty')}
                value={draft.restockQty ?? ''}
                onChange={(event) => onChange({ restockQty: event.target.value })}
              />
            )}
          </>
        )}
      </FoldGroup>
      {extra}
    </div>
  )
}
