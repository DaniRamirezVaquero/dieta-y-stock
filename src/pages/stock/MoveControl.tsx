import { Minus, Plus } from 'lucide-react'
import { useEffect, useId, useRef, useState } from 'react'
import { AmountWithUnit } from '@/components/AmountWithUnit'
import { ScrapQuestion } from '@/components/ScrapQuestion'
import { Segmented } from '@/components/Segmented'
import { Button } from '@/components/ui/button'
import { convertText, GRAMS_UNIT, type AmountUnit } from '@/lib/amountUnits'
import type { StorageLocation } from '@/lib/catalogLabels'
import type { Food } from '@/lib/foods'
import { parseAmount } from '@/lib/fractions'
import { isScrap } from '@/lib/isScrap'
import type { Pack } from '@/lib/foodPack'
import { formatNumber } from '@/lib/nutrition'
import type { StockItem } from '@/lib/stock'
import { partGrams, partSetup, type PartSetup } from '@/lib/stockPart'
import { LOCATION_IN } from '@/lib/stockView'
import { pluralizeUnit } from '@/lib/text'
import { PACK_TOLERANCE_G } from '@/lib/thawAmount'
import { asksIfThawed, moveWarning, type MoveWarning } from '@/lib/thawYield'
import { LOCATION_ICON } from './locationView'
import { MoveConfirm } from './MoveConfirm'
import { RefreezeQuestion } from './RefreezeQuestion'

const GRAM_STEP = 50
const DESTINATIONS: StorageLocation[] = ['fridge', 'pantry', 'freezer']
const TO: Record<StorageLocation, string> = { fridge: 'a la nevera', pantry: 'a la despensa', freezer: 'al congelador' }
const gramsText = (grams: number) => `${formatNumber(Math.round(grams))} g`
const capital = (text: string) => text[0].toUpperCase() + text.slice(1)
const MODES = [
  { value: 'all', label: 'Todo' },
  { value: 'part', label: 'Una parte' },
] as const

// Sin `grams`, el envase entero; `thawed`, respuesta afirmativa a «¿Se ha descongelado del todo?»; `keep`, lo que queda
// es un resto que se quiere dejar ahí (issue 420) y no hay que volver a preguntar.
export type MoveOptions = { grams?: number; thawed?: boolean; keep?: boolean }

type Props = {
  item: StockItem
  food: Food | undefined
  // El paquete de una fila de varios envases iguales (#362): `item` lleva entonces el total de la fila.
  pack?: Pack
  busy: boolean
  // Solo se llama con el movimiento ya decidido: las preguntas y avisos se resuelven aquí.
  onMove: (to: StorageLocation, options: MoveOptions) => void
}

type Pending = { to: StorageLocation; grams?: number; ask: 'thawed' | 'scrap' | MoveWarning }

// «Mover» (#315): el mismo bloque en cada envase de la ficha del alimento y en la del envase. «Todo» o «Una parte»
// (paquetes enteros si se conoce el paquete, si no gramos) y un botón por cada sitio al que puede ir.
export function MoveControl({ item, food, pack, busy, onMove }: Props) {
  const labelId = useId()
  const setup = partSetup(item, food, pack)
  const [mode, setMode] = useState<'all' | 'part'>('all')
  const [unitKey, setUnitKey] = useState(setup?.pack ? 'pack' : GRAMS_UNIT.key)
  const [text, setText] = useState(() => formatNumber(setup?.initial ?? 0))
  const [error, setError] = useState<string | null>(null)
  // Movimiento parado a la espera de una respuesta; ocupa el sitio de los destinos.
  const [pending, setPending] = useState<Pending | null>(null)
  const root = useRef<HTMLDivElement>(null)
  const refocus = useRef<StorageLocation | null>(null)
  useEffect(() => {
    if (pending || !refocus.current) return
    root.current?.querySelector<HTMLButtonElement>(`[data-to="${refocus.current}"]`)?.focus()
    refocus.current = null
  }, [pending])

  const units: AmountUnit[] = setup?.pack ? [{ key: 'pack', label: setup.pack.name, grams: setup.pack.grams }, GRAMS_UNIT] : [GRAMS_UNIT]
  const unit = units.find((candidate) => candidate.key === unitKey) ?? GRAMS_UNIT
  const inGrams = unit.key === GRAMS_UNIT.key
  // En gramos, el tope es lo que queda en el envase; en paquetes, los que caben.
  const max = !setup ? 0 : inGrams ? item.quantity : setup.max
  const part = mode === 'part' && setup !== null

  // Gramos que saldrían con lo escrito; null si no vale.
  const grams = ((): number | null => {
    const value = parseAmount(text)
    if (!setup || value === null || value <= 0 || value > max) return null
    return inGrams ? value : partGrams(value, setup as PartSetup, item)
  })()

  const reset = () => {
    setError(null)
    setPending(null)
  }
  const write = (value: string) => {
    setText(value)
    reset()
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

  // «2 briks» o «250 g».
  const amountText = (value: number): string => {
    if (setup?.pack && !inGrams) {
      const count = value / setup.pack.grams
      if (Math.abs(count - Math.round(count)) * setup.pack.grams <= PACK_TOLERANCE_G) return pluralizeUnit(Math.round(count), setup.pack.name)
    }
    return `${formatNumber(value, 2)} g`
  }
  const remaining = (): string => {
    if (grams === null) return ''
    const left = item.quantity - grams
    if (left <= PACK_TOLERANCE_G) return 'Se mueve todo'
    const amount = amountText(left)
    return `${/^1 /.test(amount) ? 'Se queda' : 'Se quedan'} ${amount} ${LOCATION_IN[item.location]}`
  }

  const request = (to: StorageLocation) => {
    let moved: number | undefined
    if (part) {
      if (grams === null) return setError(`Pon una cantidad de 1 a ${formatNumber(max)}${inGrams ? ' g' : ''}.`)
      moved = grams
    }
    // La pregunta del glaseado ya dice que se vuelve a congelar: no se pregunta dos veces.
    const ask = asksIfThawed(item, food, to) ? 'thawed' : moveWarning(item, food, to)
    if (ask) return setPending({ to, grams: moved, ask })
    // Si en el congelador quedaría un resto, se pregunta antes (issue 420).
    if (moved !== undefined && item.location === 'freezer' && isScrap(item.quantity - moved, moved, food)) return setPending({ to, grams: moved, ask: 'scrap' })
    onMove(to, moved === undefined ? {} : { grams: moved })
  }
  const answer = (thawed: boolean) => {
    if (!pending) return
    const { to, grams: moved } = pending
    setPending(null)
    onMove(to, { ...(moved === undefined ? {} : { grams: moved }), ...(thawed ? { thawed: true } : {}) })
  }
  const answerScrap = (keep: boolean) => {
    if (!pending) return
    const { to, grams: moved } = pending
    setPending(null)
    onMove(to, keep ? { grams: moved, keep: true } : {})
  }
  const cancel = () => {
    refocus.current = pending?.to ?? null
    setPending(null)
  }

  const stepButton = (dir: 1 | -1, name: string, Icon: typeof Minus) => (
    <Button type="button" size="icon" variant="outline" aria-label={name} disabled={busy} onClick={() => nudge(dir)}>
      <Icon strokeWidth={1.9} aria-hidden />
    </Button>
  )

  return (
    <div ref={root} role="group" aria-labelledby={labelId} className="flex flex-col gap-2">
      <div className="flex min-h-11 items-center justify-between gap-2">
        <span id={labelId} className="text-body font-[650]">
          Mover
        </span>
        {setup && (
          <div className="w-56 max-w-[75%]">
            <Segmented
              label="Cuánto mover"
              options={MODES}
              value={mode}
              onChange={(next) => {
                setMode(next)
                reset()
              }}
            />
          </div>
        )}
      </div>
      {part && (
        <div className="flex flex-col gap-1">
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
          <p className="text-label font-normal tabular-nums text-muted-foreground empty:hidden">{pending?.ask === 'scrap' ? '' : remaining()}</p>
        </div>
      )}
      {error && (
        <p role="alert" className="text-body text-destructive">
          {error}
        </p>
      )}
      {!pending && (
        <div className="flex gap-2">
          {DESTINATIONS.filter((to) => to !== item.location).map((to) => {
            const Icon = LOCATION_ICON[to]
            const what = part ? (grams === null ? 'una parte' : amountText(grams)) : 'todo'
            return (
              <Button
                key={to}
                type="button"
                variant="outline"
                data-to={to}
                aria-label={`Mover ${what} ${TO[to]}`}
                disabled={busy}
                className="h-auto min-h-11 min-w-0 flex-1 px-2 whitespace-normal"
                onClick={() => request(to)}
              >
                <Icon strokeWidth={1.9} aria-hidden />
                {capital(TO[to])}
              </Button>
            )
          })}
        </div>
      )}
      {pending?.ask === 'thawed' && <RefreezeQuestion busy={busy} onAnswer={answer} onCancel={cancel} />}
      {pending?.ask === 'scrap' && pending.grams !== undefined && (
        <ScrapQuestion
          fact={`Quedarían ${gramsText(item.quantity - pending.grams)} en el congelador.`}
          question="¿Los sacas también?"
          first={{ label: `Sacar los ${gramsText(item.quantity)}`, onClick: () => answerScrap(false) }}
          second={{ label: `Dejar ${gramsText(item.quantity - pending.grams)}`, onClick: () => answerScrap(true) }}
          disabled={busy}
        />
      )}
      {pending && pending.ask !== 'thawed' && pending.ask !== 'scrap' && (
        <MoveConfirm warning={pending.ask} busy={busy} onConfirm={() => answer(false)} onCancel={cancel} />
      )}
    </div>
  )
}
