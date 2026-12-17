import { useState } from 'react'
import { Button } from '@/components/ui/button'

type ConfirmDeleteProps = {
  // «Borrar alimento» / «Borrar plato»: el botón que abre la confirmación.
  label: string
  name: string
  busy: boolean
  onConfirm: () => void
}

// Confirmación en línea (nunca window.confirm): dos pasos, igual en alimentos y platos.
// mt-2 lo separa 24 px de «Guardar» (con el gap-4 del formulario) para no pulsarlo por error.
export function ConfirmDelete({ label, name, busy, onConfirm }: ConfirmDeleteProps) {
  const [asking, setAsking] = useState(false)

  if (!asking) {
    return (
      <Button type="button" variant="destructive" onClick={() => setAsking(true)} className="mt-2">
        {label}
      </Button>
    )
  }

  return (
    <div className="mt-2 flex flex-col gap-2 rounded-inner bg-secondary p-2.5">
      <p className="text-body">¿Borrar {name}? No se puede deshacer.</p>
      <div className="flex gap-2">
        <Button type="button" variant="destructive" disabled={busy} onClick={onConfirm} className="flex-1">
          {busy ? 'Borrando…' : 'Borrar'}
        </Button>
        <Button type="button" variant="outline" onClick={() => setAsking(false)}>
          Cancelar
        </Button>
      </div>
    </div>
  )
}
