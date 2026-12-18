import { useEffect, useRef } from 'react'
import { Button } from '@/components/ui/button'
import type { MealType } from '@/lib/dietLabels'
import { mealsPlural } from '@/pages/plan/planText'

type OwnDeleteConfirmProps = {
  name: string
  meal: MealType
  busy: boolean
  error: string | null
  onConfirm: () => void
  onCancel: () => void
}

// Confirmación en el sitio (nunca window.confirm) de borrar una opción propia de la casa.
export function OwnDeleteConfirm({ name, meal, busy, error, onConfirm, onCancel }: OwnDeleteConfirmProps) {
  const root = useRef<HTMLDivElement>(null)
  useEffect(() => root.current?.focus(), [])
  return (
    <div
      ref={root}
      tabIndex={-1}
      role="group"
      aria-label="Borrar opción"
      className="flex flex-col gap-2 rounded-inner bg-secondary p-2.5 outline-none"
    >
      <p className="text-body font-[650] [overflow-wrap:anywhere]">{`¿Borrar «${name}» de ${mealsPlural(meal)}?`}</p>
      <p className="text-label font-normal text-muted-foreground">
        Deja de salir en esta dieta y en las que vengan. Lo ya comido y las comidas confirmadas con ella no cambian. Los
        platos y alimentos que lleva siguen en tu catálogo.
      </p>
      {error && (
        <p role="alert" className="text-body text-destructive">
          {error}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <Button
          type="button"
          variant="destructive"
          className="flex-1 whitespace-nowrap"
          aria-disabled={busy || undefined}
          onClick={() => !busy && onConfirm()}
        >
          {busy ? 'Borrando…' : 'Borrar opción'}
        </Button>
        <Button type="button" variant="outline" className="flex-1 whitespace-nowrap" onClick={onCancel}>
          Cancelar
        </Button>
      </div>
    </div>
  )
}
