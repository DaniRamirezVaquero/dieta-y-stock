import { useId, useState, type FormEvent } from 'react'
import { Field } from '@/components/Field'
import { Button } from '@/components/ui/button'
import { householdUnit, type WantedQuantity } from '@/lib/householdUnits'
import { formatNumber, parseDecimal } from '@/lib/nutrition'

type WantedEditorProps = {
  name: string
  wanted: WantedQuantity | null
  // La unidad del producto, para escribirla junto al número cuando aún no hay cantidad.
  unit: string
  busy: boolean
  // Devuelve el error, o null si se ha guardado (cantidad null = quitarla).
  onSave: (quantity: number | null) => Promise<string | null>
}

// Cuánto comprar de un producto de casa («2 packs»): se recuerda de una semana a otra. Va dentro del panel de su fila.
export function WantedEditor({ name, wanted, unit, busy, onSave }: WantedEditorProps) {
  const errorId = useId()
  const [text, setText] = useState(wanted ? formatNumber(wanted.quantity, 2).replace('.', ',') : '1')
  const [error, setError] = useState<string | null>(null)
  const def = householdUnit(wanted?.unit ?? unit)

  async function save(quantity: number | null) {
    setError(null)
    setError(await onSave(quantity))
  }

  function submit(event: FormEvent) {
    event.preventDefault()
    const quantity = parseDecimal(text)
    if (quantity === null || quantity <= 0) return setError('Pon una cantidad mayor que 0.')
    void save(quantity)
  }

  return (
    <form role="group" aria-label={`Cantidad de ${name}`} onSubmit={submit} className="flex flex-col gap-2">
      <Field
        label={def ? `Cuánto comprar (${def.plural})` : 'Cuánto comprar'}
        inputMode="decimal"
        autoComplete="off"
        className="tabular-nums"
        errorId={error ? errorId : undefined}
        value={text}
        onChange={(event) => setText(event.target.value)}
      />
      {error && (
        <p id={errorId} role="alert" className="text-label text-destructive">
          {error}
        </p>
      )}
      <Button type="submit" disabled={busy}>
        Guardar cantidad
      </Button>
      {wanted && (
        <Button type="button" variant="ghost" disabled={busy} onClick={() => void save(null)}>
          Quitar la cantidad
        </Button>
      )}
    </form>
  )
}
