import type { Database } from '@/types/database'

export type MainKind = Database['public']['Enums']['main_kind']
export type MainKindInfo = { label: string; group: 'protein' | 'carb'; max: number | null; min: number | null }

// Topes y mínimos por tipo, en gramos del catálogo. Proteínas: PRD 36.0 (03-12-2026). Hidratos: PRD 52
// (10-12-2026), un poco por encima de las raciones de la SENC. El tope no es la ración por defecto, sino
// hasta dónde puede subir el motor si el día lo pide.
export const MAIN_KINDS: Record<MainKind, MainKindInfo> = {
  lean: { label: 'Proteína magra', group: 'protein', max: 250, min: null },
  fatty: { label: 'Proteína grasa', group: 'protein', max: 200, min: null },
  canned: { label: 'Conserva o ahumado', group: 'protein', max: 120, min: null },
  egg: { label: 'Huevo', group: 'protein', max: 240, min: null },
  egg_white: { label: 'Claras', group: 'protein', max: 250, min: null },
  cold_cut: { label: 'Embutido', group: 'protein', max: 100, min: null },
  dairy: { label: 'Lácteo', group: 'protein', max: 250, min: null },
  fatty_cheese: { label: 'Queso graso', group: 'protein', max: 80, min: null },
  bone_in: { label: 'Con hueso', group: 'protein', max: 300, min: null },
  dry_carb: { label: 'Pasta, arroz o legumbre en seco', group: 'carb', max: 100, min: 40 },
  tuber: { label: 'Patata, boniato o ñoquis', group: 'carb', max: 250, min: 100 },
  bread: { label: 'Pan', group: 'carb', max: 80, min: 30 },
}
export const MAIN_KIND_VALUES = Object.keys(MAIN_KINDS) as MainKind[]

// Valor del JSON de la importación (`tipo_principal`) → tipo.
export const MAIN_KIND_FROM_JSON = {
  magra: 'lean', grasa: 'fatty', conserva: 'canned', huevo: 'egg', claras: 'egg_white', embutido: 'cold_cut',
  lacteo: 'dairy', queso_graso: 'fatty_cheese', con_hueso: 'bone_in', seco: 'dry_carb', tuberculo: 'tuber', pan: 'bread',
} as const satisfies Record<string, MainKind>
export type MainKindJson = keyof typeof MAIN_KIND_FROM_JSON

export function mainKindOptionLabel(kind: MainKind): string {
  const { label, min, max } = MAIN_KINDS[kind]
  if (min !== null && max !== null) return `${label} · ${min}–${max} g`
  if (max !== null) return `${label} · hasta ${max} g`
  return min !== null ? `${label} · desde ${min} g` : label
}

export function mainKindsFor(category: 'protein' | 'carb' | 'other'): MainKind[] {
  const kinds = [...MAIN_KIND_VALUES]
  return category === 'other' ? kinds : [...kinds.filter((kind) => MAIN_KINDS[kind].group === category), ...kinds.filter((kind) => MAIN_KINDS[kind].group !== category)]
}
