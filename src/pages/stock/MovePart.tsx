import { Minus, Plus, Scissors } from 'lucide-react'
import { useState } from 'react'
import { AmountWithUnit } from '@/components/AmountWithUnit'
import { Segmented } from '@/components/Segmented'
import { Button } from '@/components/ui/button'
import { convertText, GRAMS_UNIT, type AmountUnit } from '@/lib/amountUnits'
import { LOCATION_LABEL, options, type StorageLocation } from '@/lib/catalogLabels'
import { parseAmount } from '@/lib/fractions'
import { formatNumber } from '@/lib/nutrition'
import type { StockItem } from '@/lib/stock'
import { partGrams, type PartSetup } from '@/lib/stockPart'
import { PACK_TOLERANCE_G } from '@/lib/thawAmount'

const GRAM_STEP = 50
const LOCATIONS: StorageLocation[] = ['pantry', 'fridge', 'freezer']

type Props = {
  item: StockItem
  setup: PartSetup
  busy: boolean
  // Gramos que se mandan y destino; quien lo usa hace la llamada y recarga.
  onMove: (grams: number, to: StorageLocation) => void
}

// «Mover una parte»: lo que se saca del envase (paquetes enteros si se conoce el paquete, si no gramos) y a dónde.
export function MovePart({ item, setup, busy, onMove }: Props) {
  const [open, setOpen] = useState(false)
  const units: AmountUnit[] = setup.pack ? [{ key: 'pack', label: setup.pack.name, grams: setup.pack.grams }, GRAMS_UNIT] : [GRAMS_UNIT]
  const [unitKey, setUnitKey] = useState(units[0].key)
  const unit = units.find((candidate) => candidate.key === unitKey) ?? GRAMS_UNIT
  const inGrams = unit.key === GRAMS_UNIT.key
  // En gramos, el tope es lo que queda en el envase; en paquetes, los que caben.
  const max = inGrams ? item.quantity : setup.max
  const [text, setText] = useState(() => formatNumber(setup.initial))
  const others = LOCATIONS.filter((location) => location !== item.location)
  const [to, setTo] = useState<StorageLocation>(others.includes('fridge') ? 'fridge' : others[0])
  const [error, setError] = useState<string | null>(null)

  const write = (value: string) => {
    setText(value)
    setError(null)
  }

  const changeUnit = (key: string) => {
    const next = units.find((candidate) => candidate.key === key)
    if (!next) return
    setUnitKey(key)
    const converted = convertText(text, unit, next)
    // Los paquetes admiten una holgura: al pasar a gramos no puede salir más de lo que queda.
    const over = next.key === GRAMS_UNIT.key ? (parseAmount(converted) ?? 0) - item.quantity : 0
    write(over > 0 && over <= PACK_TOLERANCE_G ? formatNumber(item.quantity, 2) : converted)
  }

  const nudge = (dir: 1 | -1) => {
    const step = inGrams ? GRAM_STEP : 1
    write(formatNumber(Math.min(max, Math.max(1, Math.round((parseAmount(text) ?? 0) + dir * step)))))
  }

  const submit = () => {
    const value = parseAmount(text)
    if (value === null || value <= 0 || value > max) {
      setError(`Pon una cantidad de 1 a ${formatNumber(max)}${inGrams ? ' g' : ''}.`)
      return
    }
    onMove(inGrams ? value : partGrams(value, setup, item), to)
  }

  const stepButton = (dir: 1 | -1, name: string, Icon: typeof Minus) => (
    <Button type="button" size="icon" variant="outline" aria-label={name} disabled={busy} onClick={() => nudge(dir)}>
      <Icon strokeWidth={1.9} aria-hidden />
    </Button>
  )

  if (!open) {
    return (
      <Button type="button" variant="outline" disabled={busy} onClick={() => setOpen(true)}>
        <Scissors strokeWidth={1.9} aria-hidden />
        Mover una parte
      </Button>
    )
  }

  return (
    <div className="flex flex-col gap-3 rounded-inner bg-secondary p-3">
      <AmountWithUnit
        label="Cantidad"
        value={text}
        unit={unit}
        units={units}
        onUnitChange={changeUnit}
        onChange={write}
        disabled={busy}
        before={stepButton(-1, 'Menos', Minus)}
        after={stepButton(1, 'Más', Plus)}
      />
      <Segmented label="A" showLabel inPanel options={options(LOCATION_LABEL).filter((option) => others.includes(option.value))} value={to} onChange={setTo} />
      {error && (
        <p role="alert" className="text-body text-destructive">
          {error}
        </p>
      )}
      <div className="flex gap-2">
        <Button type="button" disabled={busy} className="flex-1" onClick={submit}>
          {busy ? 'Moviendo…' : 'Mover'}
        </Button>
        <Button type="button" variant="outline" disabled={busy} onClick={() => setOpen(false)}>
          Cancelar
        </Button>
      </div>
    </div>
  )
}
