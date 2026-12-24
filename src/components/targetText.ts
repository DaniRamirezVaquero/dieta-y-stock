import { formatDecimal } from '@/lib/decimal'
import { MIN_CARBS_G, type Recommendation, type RecommendationLimit } from '@/lib/recommendedTarget'

export const WARNING_BOX = 'flex gap-2 rounded-card bg-warning-soft p-3 text-body text-warning-foreground'

const joined = (parts: string[]): string =>
  parts.length < 2 ? (parts[0] ?? '') : `${parts.slice(0, -1).join(', ')} y ${parts.at(-1)}`

// Los topes y suelos que han actuado en el Recomendado, en una frase (null si ninguno).
export function limitsText({ limits, band }: Recommendation): string | null {
  const names: Record<RecommendationLimit, string | null> = {
    cap25: 'el tope del 25 % de tu gasto',
    capKcal: `el tope de ${formatDecimal(band !== null && band >= 3 ? 750 : 500, 0)} kcal de recorte`,
    surplusCap: 'el tope del +10 % de tu gasto',
    bmr: 'tu basal como suelo',
    carbs: `el mínimo de ${MIN_CARBS_G} g de hidratos`,
    fatFloor: 'el suelo de grasa',
    underweight: null,
  }
  const applied = limits.flatMap((limit) => names[limit] ?? [])
  return applied.length > 0 ? `Aplicado: ${joined(applied)}. Se recalcula con cada medida.` : null
}
