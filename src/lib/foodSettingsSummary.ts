import { LOCATION_LABEL } from '@/lib/catalogLabels'
import { looseByFormat } from '@/lib/foodPack'
import type { FoodDraft } from '@/lib/foods'
import { mainKindOptionLabel } from '@/lib/mainKinds'
import { formatNumber, parseDecimal } from '@/lib/nutrition'
import { DEFAULT_STEP_G } from '@/lib/portionRounding'

export type FoodSettingsGroup = 'keep' | 'open' | 'units' | 'portion' | 'purchase'

// Etiquetas cortas del control de conservación; las largas (`KEEPING_LABEL`) siguen en el resto de la ficha.
export const KEEPING_SHORT: Record<FoodDraft['keeping'], string> = {
  keeps: 'Aguanta',
  weekly: 'En su semana',
  freezes: 'Se congela',
}

// En despensa nada se guarda en el congelador, así que «Se congela» se comporta como «Aguanta» (el dato no cambia).
export function shownKeeping(draft: FoodDraft): FoodDraft['keeping'] {
  return draft.location === 'pantry' && draft.keeping === 'freezes' ? 'keeps' : draft.keeping
}

// La casilla «¿Caduca una vez abierto?»: lo que haya hecho la persona o, si no la ha tocado, si hay días.
export function openExpires(draft: FoodDraft): boolean {
  return draft.openExpires ?? draft.openDays.trim() !== ''
}

// La casilla «Es un envase que se abre»: la marca guardada o tocada y, sin ella, lo que dice el formato de compra.
export function opensPack(draft: FoodDraft): boolean {
  return (
    draft.opens ??
    !looseByFormat({
      expires: openExpires(draft),
      openUnit: (draft.openUnit ?? '') !== '',
      byWeight: draft.purchaseUnit === '' && draft.purchaseStepG.trim() !== '',
      unitName: draft.purchaseUnit === '' ? undefined : draft.purchaseUnit,
    })
  )
}

const number = (text: string) => {
  const value = parseDecimal(text)
  return value === null ? null : formatNumber(value)
}
const grams = (text: string) => {
  const value = number(text)
  return value === null ? null : `${value} g`
}

const join = (parts: Array<string | false | null | undefined>) => parts.filter(Boolean).join(' · ')

function keepSummary(draft: FoodDraft): string {
  const presence = draft.stockMode === 'presence'
  const yieldPct = number(draft.thawYieldPct ?? '')
  return join([
    KEEPING_SHORT[shownKeeping(draft)],
    !presence && !draft.thawNeeded && 'sin descongelar',
    !presence && draft.thawNeeded && yieldPct && `rinde ${yieldPct} %`,
    presence && draft.openDays.trim() !== '' && `dura ${draft.openDays.trim()} ${draft.openDays.trim() === '1' ? 'día' : 'días'} en casa`,
  ])
}

function openSummary(draft: FoodDraft): string {
  if (!opensPack(draft)) return 'No es un envase que se abra'
  const days = draft.openDays.trim()
  const expiry = !openExpires(draft) ? 'No caduca' : days === '' ? 'Faltan los días' : `Dura ${days} ${days === '1' ? 'día' : 'días'}`
  const place = draft.openedLocation
  const moves =
    place === '' ? 'no se mueve' : `pasa ${place === 'freezer' ? 'al' : 'a la'} ${LOCATION_LABEL[place].toLowerCase()}`
  return join([expiry, moves])
}

function unitsSummary(draft: FoodDraft): string {
  const named = draft.units.filter((unit) => unit.name.trim() !== '')
  return join(named.map((unit) => [unit.name.trim(), grams(unit.grams)].filter(Boolean).join(' '))) || 'Ninguna'
}

function portionSummary(draft: FoodDraft): string {
  const step = number(draft.portionStepG) ?? String(DEFAULT_STEP_G[draft.category])
  const max = draft.category === 'protein' ? grams(draft.maxServingG) : null
  const range = draft.mainKind === '' ? undefined : mainKindOptionLabel(draft.mainKind).split(' · ')[1]
  return join([
    draft.portionUnit !== '' ? `En ${draft.portionUnit}` : `En gramos, de ${step} en ${step}`,
    max ? `máx. ${max}` : range,
  ])
}

function purchaseSummary(draft: FoodDraft): string {
  const at = draft.stockMode === 'by_pack' ? (draft.restockAt ?? '').trim() : ''
  return join([purchaseFormatSummary(draft), at !== '' && `pide al quedar ${at}`])
}

function purchaseFormatSummary(draft: FoodDraft): string {
  if (draft.purchaseUnit !== '') return join([`Por ${draft.purchaseUnit}`, draft.openUnit && `dentro, ${draft.openUnit}`])
  const step = number(draft.purchaseStepG)
  return step ? `Por gramos, de ${step} en ${step}` : 'Por gramos, lo calcula la app'
}

// La línea de cada grupo de «Más ajustes», para saber lo que tiene puesto sin abrirlo.
export function foodSettingsSummary(draft: FoodDraft): Record<FoodSettingsGroup, string> {
  return {
    keep: keepSummary(draft),
    open: openSummary(draft),
    units: unitsSummary(draft),
    portion: portionSummary(draft),
    purchase: purchaseSummary(draft),
  }
}
