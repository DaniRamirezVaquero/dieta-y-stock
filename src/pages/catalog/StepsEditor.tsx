import { Trash2 } from 'lucide-react'
import { useId, useState } from 'react'
import { FloatingNotice } from '@/components/FloatingNotice'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { DISH_STEPS_MAX, DISH_STEP_MAX_LENGTH } from '@/lib/dishSteps'

type StepsEditorProps = {
  steps: string[]
  onChange: (steps: string[]) => void
  // id del mensaje de error si el fallo es de los pasos.
  errorId?: string
}

// Lista editable de pasos breves: añadir, editar y quitar. Los pasos en blanco se descartan al guardar.
export function StepsEditor({ steps, onChange, errorId }: StepsEditorProps) {
  const baseId = useId()
  // El último paso quitado con algo escrito: se puede volver a poner en su sitio.
  const [removed, setRemoved] = useState<{ text: string; index: number } | null>(null)
  const remove = (index: number) => {
    if (steps[index].trim() !== '') setRemoved({ text: steps[index], index })
    onChange(steps.filter((_, i) => i !== index))
  }
  const restore = () => {
    if (!removed) return
    onChange(steps.toSpliced(removed.index, 0, removed.text))
    setRemoved(null)
  }
  const update = (index: number, value: string) => onChange(steps.map((step, i) => (i === index ? value : step)))

  return (
    <div className="flex flex-col gap-2">
      <h2 className="text-section">Pasos</h2>
      <p className="text-label font-normal text-muted-foreground">Frases cortas para cocinarlo, sin cantidades.</p>
      {steps.map((step, index) => (
        <div key={index} className="flex flex-col gap-2 rounded-inner bg-secondary p-2.5">
          <div className="flex items-center justify-between gap-2">
            <Label htmlFor={`${baseId}-${index}`}>Paso {index + 1}</Label>
            <Button
              type="button"
              size="icon"
              variant="outline"
              aria-label={`Quitar paso ${index + 1}`}
              onClick={() => remove(index)}
            >
              <Trash2 strokeWidth={1.9} aria-hidden />
            </Button>
          </div>
          <Textarea
            id={`${baseId}-${index}`}
            value={step}
            maxLength={DISH_STEP_MAX_LENGTH}
            className="min-h-20 bg-card font-sans"
            aria-invalid={errorId ? true : undefined}
            aria-describedby={errorId}
            onChange={(event) => update(index, event.target.value)}
          />
          <p className="text-label font-normal text-muted-foreground tabular-nums">
            {step.length}/{DISH_STEP_MAX_LENGTH}
          </p>
        </div>
      ))}
      <Button
        type="button"
        variant="outline"
        disabled={steps.length >= DISH_STEPS_MAX}
        onClick={() => onChange([...steps, ''])}
      >
        {steps.length >= DISH_STEPS_MAX ? `Máximo ${DISH_STEPS_MAX} pasos` : 'Añadir paso'}
      </Button>
      {removed && <FloatingNotice message="Paso quitado." onDismiss={() => setRemoved(null)} onUndo={restore} />}
    </div>
  )
}
