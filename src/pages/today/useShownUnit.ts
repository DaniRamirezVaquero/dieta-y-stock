import { useState } from 'react'
import { amountFieldText, foodAmountUnits, GRAMS_UNIT, type AmountUnit } from '@/lib/amountUnits'
import type { Food } from '@/lib/foods'
import { amountText, gramsFromText, unitLabel, type FieldUnit } from '@/lib/mealUnits'
import { formatNumber } from '@/lib/nutrition'
import { useUnitMemory } from './unitMemory'

// Mejora 45 (9): en la confirmación, cómo se escribe una cantidad (gramos o una unidad casera del alimento). El texto
// de la fila sigue siendo el de siempre, en la unidad deducida (`base`); esto solo cambia lo que se ve y se teclea, así
// que lo que se guarda y descuenta del stock son los mismos gramos y la unidad elegida no se guarda como dato
// (al confirmar, este móvil la recuerda: `unitMemory`).

const SAME_GRAMS = 0.006
const asFieldUnit = (unit: AmountUnit): FieldUnit | null => (unit.key === GRAMS_UNIT.key ? null : { name: unit.label, grams: unit.grams })

// Los gramos escritos en la unidad deducida, con los decimales que hagan falta para no perder ni 0,01 g.
function textInBase(grams: number, base: FieldUnit | null): string {
  const text = amountText(grams, base)
  if (!base) return text
  const back = gramsFromText(text, base)
  return back !== null && Math.abs(back - grams) <= SAME_GRAMS ? text : formatNumber(grams / base.grams, 4)
}

export type ShownUnit = {
  // Con una sola unidad (gramos, o la deducida sin otras caseras) no hay selector y todo queda como antes.
  hasSelect: boolean
  units: AmountUnit[]
  unit: AmountUnit
  // Lo que enseña el campo, en la unidad elegida.
  value: string
  // Los gramos de lo escrito; null si no vale.
  grams: number | null
  onChange: (text: string) => void
  onUnit: (key: string) => void
}

// Qué unidades hay para escribir un alimento y cuál se ve: la recordada, la preferida o la deducida.
function pickUnit(food: Food | undefined, base: FieldUnit | null, key: string | null, prefer: FieldUnit | null) {
  const listed = food ? foodAmountUnits(food) : [GRAMS_UNIT]
  const named = base ? listed.find((unit) => unit.label.toLocaleLowerCase('es') === base.name.toLocaleLowerCase('es')) : GRAMS_UNIT
  const baseUnit: AmountUnit = named ?? { key: `base:${base?.name}`, label: base?.name ?? GRAMS_UNIT.label, grams: base?.grams ?? 1 }
  const units = named || !food ? listed : [baseUnit, ...listed]
  const preferred = key === null && prefer ? units.find((candidate) => candidate.label.toLocaleLowerCase('es') === prefer.name.toLocaleLowerCase('es')) : undefined
  const unit = units.find((candidate) => candidate.key === key) ?? preferred ?? baseUnit
  return { baseUnit, units, unit }
}

// Una cantidad con su unidad, como la enseña su campo («180 g», «1 pieza»).
export function shownAmount(food: Food | undefined, base: FieldUnit | null, grams: number, key: string | null, prefer: FieldUnit | null = null): string {
  const { baseUnit, unit } = pickUnit(food, base, key, prefer)
  const amount = grams / unit.grams
  const value = unit.key === baseUnit.key ? amountText(grams, base) : amountFieldText(amount, unit)
  return `${value}\u00a0${unitLabel(asFieldUnit(unit), amount)}`
}

type Input = {
  food: Food | undefined
  // La unidad en que viene el texto (la deducida); null = gramos.
  base: FieldUnit | null
  text: string
  onText: (text: string) => void
  // La unidad con la que empieza la fila si no se ha elegido otra (un alimento añadido en piezas, por ejemplo).
  prefer?: FieldUnit | null
}

export function useShownUnit({ food, base, text, onText, prefer = null }: Input): ShownUnit {
  const memory = useUnitMemory(food?.id)
  const [key, setKey] = useState(memory.recalled)
  const [draft, setDraft] = useState<string | null>(null)
  const { baseUnit, units, unit } = pickUnit(food, base, key, prefer)
  const grams = gramsFromText(text, base)
  const hasSelect = food !== undefined && units.length > 1
  const onUnit = (next: string) => {
    memory.remember(next)
    setKey(next)
    setDraft(null)
  }
  if (unit.key === baseUnit.key) {
    return { hasSelect, units, unit, value: text, grams, onChange: onText, onUnit }
  }
  const shownUnit = asFieldUnit(unit)
  // Lo tecleado se conserva tal cual mientras diga lo mismo que el texto de la fila («1/», «0,» a medias).
  const drafted = draft !== null && gramsFromText(draft, shownUnit) === grams
  const value = drafted ? draft : grams === null ? text : amountFieldText(grams / unit.grams, unit)
  return {
    hasSelect,
    units,
    unit,
    value,
    grams,
    onChange: (next) => {
      setDraft(next)
      const written = gramsFromText(next, shownUnit)
      onText(written === null ? '' : textInBase(written, base))
    },
    onUnit,
  }
}
