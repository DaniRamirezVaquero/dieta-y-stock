import { Calculator } from 'lucide-react'
import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { formatDecimal } from '@/lib/decimal'
import { saveTargetOffer, type Profile } from '@/lib/profiles'
import { paceOf } from '@/lib/recommendedTarget'
import type { DailyTarget } from '@/lib/targets'

type Props = {
  householdId: string
  userId: string
  current: DailyTarget
  recommended: DailyTarget
  onChange: (changes: Partial<Profile>) => void
}

const paceText = (target: DailyTarget): string =>
  target.weightKg ? `${formatDecimal(Math.abs(paceOf(target.tdeeKcal, target.kcal, target.weightKg)), 2)} %` : '—'

export function TargetOffer({ householdId, userId, current, recommended, onChange }: Props) {
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const diff = recommended.kcal - current.kcal

  async function choose(use: boolean) {
    setSaving(true)
    setError(null)
    const result = await saveTargetOffer(householdId, userId, use ? { use } : { use, kcal: recommended.kcal })
    setSaving(false)
    if (result.error) setError(result.error.message)
    else onChange(result.data)
  }

  const rows: ReadonlyArray<[string, string, string]> = [
    ['Calorías', formatDecimal(current.kcal, 0), formatDecimal(recommended.kcal, 0)],
    ['Proteína', `${current.proteinG} g`, `${recommended.proteinG} g`],
    ['Grasa', `${current.fatG} g`, `${recommended.fatG} g`],
    ['Hidratos', `${current.carbsG} g`, `${recommended.carbsG} g`],
    ['Ritmo semanal', paceText(current), paceText(recommended)],
  ]

  return (
    <div className="flex flex-col gap-3 rounded-inner bg-secondary px-3 py-3">
      <div className="flex gap-2">
        <Calculator className="mt-0.5 size-5 shrink-0 text-primary" strokeWidth={1.9} aria-hidden />
        <div>
          <p className="text-body font-[650] tabular-nums">Táper recomienda {formatDecimal(recommended.kcal, 0)} kcal</p>
          <p className="text-label font-normal text-muted-foreground">
            {formatDecimal(Math.abs(diff), 0)} {diff < 0 ? 'menos' : 'más'} que ahora. Tu objetivo no cambia si no lo eliges.
          </p>
        </div>
      </div>
      <table className="w-full text-body tabular-nums">
        <thead>
          <tr className="text-label font-normal text-muted-foreground">
            <th scope="col"><span className="sr-only">Dato</span></th>
            <th scope="col" className="text-right font-normal">Manual</th>
            <th scope="col" className="text-right font-normal">Recomendado</th>
          </tr>
        </thead>
        <tbody>
          {rows.map(([name, before, after]) => (
            <tr key={name} className="border-t border-border">
              <th scope="row" className="py-1.5 text-left font-normal">{name}</th>
              <td className="py-1.5 text-right">{before}</td>
              <td className="py-1.5 text-right font-[650]">{after}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {error && (
        <p role="alert" className="text-body text-destructive">
          {error}
        </p>
      )}
      <div className="flex gap-2">
        <Button type="button" className="min-h-11 flex-1" disabled={saving} onClick={() => void choose(true)}>
          Usar recomendado
        </Button>
        <Button type="button" variant="outline" className="min-h-11" disabled={saving} onClick={() => void choose(false)}>
          Ahora no
        </Button>
      </div>
    </div>
  )
}
