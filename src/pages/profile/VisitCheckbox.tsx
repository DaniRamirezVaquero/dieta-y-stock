import { Stethoscope } from 'lucide-react'
import { useId } from 'react'
import { ChoiceInput } from '@/components/ChoiceInput'

// La marca de «ese día hubo visita»: desde ella cuenta el resumen del nutricionista (fase 59).
export function VisitCheckbox({ checked, onChange }: { checked: boolean; onChange: (checked: boolean) => void }) {
  const titleId = useId()
  const helpId = useId()
  return (
    <label className="flex min-h-12 items-center gap-3 rounded-inner bg-secondary px-3 py-2.5">
      <ChoiceInput type="checkbox" checked={checked} onChange={(event) => onChange(event.target.checked)} aria-labelledby={titleId} aria-describedby={helpId} />
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span id={titleId} className="text-body font-[650]">
          Visita con el nutricionista
        </span>
        <span id={helpId} className="text-label font-normal text-muted-foreground">
          Su resumen contará desde este día.
        </span>
      </span>
      <Stethoscope className="size-5 shrink-0 text-muted-foreground" strokeWidth={1.9} aria-hidden />
    </label>
  )
}
