import { useState } from 'react'
import { Button } from '@/components/ui/button'

type ConfirmDeleteProps = {
  // «Borrar alimento» / «Borrar plato»: el botón que abre la confirmación.
  label: string
  name: string
  busy: boolean
  onConfirm: () => void
  // Lo que se lleva por delante además de sí mismo (p. ej. sus envases); null si nada.
  loadCascade?: () => Promise<Cascade | null>
}

export type Cascade = { warning: string; confirmLabel: string }

// Confirmación en línea (nunca window.confirm): dos pasos, igual en alimentos y platos.
// mt-2 lo separa 24 px de «Guardar» (con el gap-4 del formulario) para no pulsarlo por error.
export function ConfirmDelete({ label, name, busy, onConfirm, loadCascade }: ConfirmDeleteProps) {
  const [asking, setAsking] = useState(false)
  // undefined = aún mirándolo: no se puede confirmar sin saberlo.
  const [cascade, setCascade] = useState<Cascade | null | undefined>(null)

  const ask = () => {
    setAsking(true)
    if (!loadCascade) return
    setCascade(undefined)
    void loadCascade().then(setCascade)
  }

  if (!asking) {
    return (
      <Button type="button" variant="destructive" onClick={ask} className="mt-2">
        {label}
      </Button>
    )
  }

  return (
    <div className="mt-2 flex flex-col gap-2 rounded-inner bg-secondary p-2.5">
      <p className="text-body break-words">
        ¿Borrar {name}? {cascade ? `${cascade.warning} ` : ''}No se puede deshacer.
      </p>
      <div className="flex flex-wrap gap-2">
        <Button type="button" variant="destructive" disabled={busy || cascade === undefined} onClick={onConfirm} className="flex-1">
          {busy ? 'Borrando…' : (cascade?.confirmLabel ?? 'Borrar')}
        </Button>
        <Button type="button" variant="outline" onClick={() => setAsking(false)}>
          Cancelar
        </Button>
      </div>
    </div>
  )
}
