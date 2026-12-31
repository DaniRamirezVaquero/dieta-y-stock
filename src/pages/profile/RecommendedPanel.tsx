import { limitsText } from '@/components/targetText'
import { formatDecimal } from '@/lib/decimal'
import { FAT_KCAL_SHARE, type ProteinBasis } from '@/lib/recommendedTarget'
import type { TargetStatus } from '@/lib/targets'

const BASIS: Record<ProteinBasis, string> = {
  lean: 'de masa magra',
  weight: 'de peso',
  referenceWeight: 'de peso a IMC 25',
}

function Tile({ label, value, detail }: { label: string; value: string; detail: string }) {
  return (
    <div className="flex min-w-0 flex-col items-center rounded-inner bg-card px-1 py-2 text-center">
      <span className="text-label font-normal text-muted-foreground">{label}</span>
      <span className="text-[17px] leading-tight font-[750] tabular-nums">{value}</span>
      <span className="text-label font-normal text-muted-foreground">{detail}</span>
    </div>
  )
}

// #72: en Recomendado los tres valores se ven calculados (con sus gramos), no se escriben.
type RecommendedPanelProps = {
  status: Extract<TargetStatus, { status: 'ready' }> | null
  sexChosen: boolean
  // Con una etapa activa, el cálculo es el que valdrá sin ella.
  withoutStage?: boolean
}

export function RecommendedPanel({ status, sexChosen, withoutStage = false }: RecommendedPanelProps) {
  if (!status) {
    return (
      <div className="flex flex-col gap-1 rounded-inner bg-secondary px-3 py-2.5">
        <p className="text-body font-[650]">Aún no podemos calcularlo</p>
        <p className="text-label font-normal text-muted-foreground">
          {sexChosen ? 'Guarda' : 'Elige tu sexo, guarda'} el perfil y añade una medida: el ajuste, la proteína y la grasa salen solos.
        </p>
      </div>
    )
  }
  const { recommendation: rec, target } = status
  const pct = Math.round(rec.adjustmentPct)
  const signed = pct === 0 ? '0 %' : `${pct < 0 ? '−' : '+'}${Math.abs(pct)} %`
  const fromShare = rec.fatG <= (FAT_KCAL_SHARE * rec.kcal) / 9 + 0.5
  const leanFloor = !fromShare && target.leanMassKg !== null && Math.abs(rec.fatG - target.leanMassKg) < 0.5
  const fatValue = fromShare ? `${Math.round(FAT_KCAL_SHARE * 100)} %` : `${formatDecimal(leanFloor ? 1 : rec.fatGPerKg, 2)} g/kg`
  const fatDetail = fromShare ? `${fatValue} de las kcal` : `${fatValue} ${leanFloor ? 'de masa magra' : 'de peso'}`
  const limits = limitsText(rec)
  return (
    <div className="flex flex-col gap-2 rounded-inner bg-secondary px-3 py-2.5">
      <p className="text-body font-[650] tabular-nums">
        {withoutStage && 'Sin etapa: '}
        {signed} · unas {formatDecimal(rec.kcal, 0)} kcal/día · ritmo estimado {formatDecimal(Math.abs(rec.pacePct), 2)} %/semana
      </p>
      <div className="grid grid-cols-3 gap-1.5">
        <Tile label="Ajuste" value={signed} detail="sobre tu gasto" />
        <Tile label="Proteína" value={`${target.proteinG} g`} detail={`${formatDecimal(rec.proteinPerBasis, 1)} g/kg ${BASIS[rec.proteinBasis]}`} />
        <Tile label="Grasa" value={`${target.fatG} g`} detail={fatDetail} />
      </div>
      {limits && <p className="text-label font-normal text-muted-foreground">{limits}</p>}
      <p className="text-label font-normal text-muted-foreground">Si pasas a Manual, partes de estos valores y dejan de cambiar solos.</p>
    </div>
  )
}
