import { Check } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { Link } from 'react-router'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { cn } from '@/lib/utils'

type StepState = 'done' | 'now' | 'idle'

function Step({ number, state, title, detail, action }: { number: 1 | 2; state: StepState; title: string; detail: string; action?: ReactNode }) {
  return (
    <div className="flex flex-col gap-3">
      <div className="flex gap-3">
        <span
          aria-hidden
          className={cn(
            'flex size-7 shrink-0 items-center justify-center rounded-full text-label font-bold',
            state === 'done' && 'bg-primary text-primary-foreground',
            state === 'now' && 'border-2 border-primary text-primary',
            state === 'idle' && 'border-2 border-field-border text-muted-foreground',
          )}
        >
          {state === 'done' ? <Check className="size-4" strokeWidth={2.6} /> : number}
        </span>
        <div className="flex min-w-0 flex-col gap-0.5">
          <h3 className={cn('text-section', state === 'idle' && 'text-muted-foreground')}>{title}</h3>
          <p className="text-label font-normal text-muted-foreground">{detail}</p>
        </div>
      </div>
      {action}
    </div>
  )
}

const WEIGHT_DETAIL = 'Con él sale tu objetivo y los gramos de cada comida.'

type FirstStepsProps = {
  // El formulario del perfil nuevo; null si ya está guardado.
  profileForm: ReactNode
  weightPath: string
  // La corrección de kcal aceptada, si la hay: se puede quitar aunque falte la medida.
  correction?: ReactNode
}

// Primer uso: primero los datos y después el primer peso, que es lo que falta para calcular el objetivo.
export function FirstSteps({ profileForm, weightPath, correction }: FirstStepsProps) {
  const [filling, setFilling] = useState(false)
  if (profileForm && filling) return profileForm

  return (
    <Card>
      {profileForm ? (
        <Step
          number={1}
          state="now"
          title="Paso 1 de 2: tus datos"
          detail="Sexo, nacimiento, altura, actividad y qué buscas. Lo demás ya viene puesto."
          action={
            <Button type="button" className="min-h-11" onClick={() => setFilling(true)}>
              Rellenar
            </Button>
          }
        />
      ) : (
        <Step number={1} state="done" title="Tus datos" detail="Guardados. Los cambias en «Perfil», aquí debajo." />
      )}
      <div className="border-t border-border" />
      <Step
        number={2}
        state={profileForm ? 'idle' : 'now'}
        title="Paso 2 de 2: tu primer peso"
        detail={WEIGHT_DETAIL}
        action={
          !profileForm && (
            <Button asChild className="min-h-11">
              <Link to={weightPath}>Apuntar peso</Link>
            </Button>
          )
        }
      />
      {correction}
    </Card>
  )
}
