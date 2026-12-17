import { Trash2 } from 'lucide-react'
import { Field } from '@/components/Field'
import { Button } from '@/components/ui/button'
import type { FoodDraft } from '@/lib/foods'

type Units = FoodDraft['units']

type UnitsEditorProps = { units: Units; onChange: (units: Units) => void }

export function UnitsEditor({ units, onChange }: UnitsEditorProps) {
  const update = (index: number, patch: Partial<Units[number]>) =>
    onChange(units.map((unit, i) => (i === index ? { ...unit, ...patch } : unit)))

  return (
    <div className="flex flex-col gap-2">
      <h2 className="text-section">Unidades caseras</h2>
      <p className="text-label font-normal text-muted-foreground">
        Ejemplo: 1 tostada = 30 g. Se usa para las cantidades caseras de la dieta.
      </p>
      {units.map((unit, index) => (
        <div key={unit.key} className="flex items-end gap-2">
          <div className="flex-1">
            <Field
              label="Unidad"
              placeholder="tostada"
              maxLength={30}
              autoComplete="off"
              value={unit.name}
              onChange={(event) => update(index, { name: event.target.value })}
            />
          </div>
          <div className="w-24">
            <Field
              label="Gramos"
              inputMode="decimal"
              autoComplete="off"
              className="tabular-nums"
              value={unit.grams}
              onChange={(event) => update(index, { grams: event.target.value })}
            />
          </div>
          <Button
            type="button"
            size="icon"
            variant="outline"
            aria-label={`Quitar ${unit.name || 'unidad'}`}
            onClick={() => onChange(units.filter((_, i) => i !== index))}
          >
            <Trash2 strokeWidth={1.9} aria-hidden />
          </Button>
        </div>
      ))}
      <Button type="button" variant="outline" onClick={() => onChange([...units, { key: crypto.randomUUID(), name: '', grams: '' }])}>
        Añadir unidad
      </Button>
    </div>
  )
}
