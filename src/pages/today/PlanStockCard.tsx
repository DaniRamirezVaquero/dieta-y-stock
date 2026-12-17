import { ChevronDown, TriangleAlert } from 'lucide-react'
import { useEffect, useId, useRef, useState } from 'react'
import { PersonDot } from '@/components/PersonDot'
import { Badge } from '@/components/ui/badge'
import { Card, CardTitle } from '@/components/ui/card'
import { allocationText, stockPerLine } from '@/lib/mealAllocation'
import type { ProposalLine } from '@/lib/mealConsumption'
import { lineAmount } from '@/lib/mealUnits'
import { LineRow } from './ConsumptionLineRow'
import { lineLabels } from './lineLabels'
import type { RowEdit } from './RowActions'
import type { Culillo } from './useCulillos'
import type { DayPerson, DayView } from './useDayPortions'

// Un objeto nuevo en cada intento de guardar: así la tarjeta vuelve a llevar el foco aunque el texto se repita.
export type PlanError = { message: string }

const POT_TITLE = 'De la olla'

type Props = {
  lines: ProposalLine[]
  people: DayPerson[]
  textOf: (line: ProposalLine) => string
  invalid: ReadonlySet<string>
  stock: DayView['stock']
  foods: DayView['catalog']['foods']
  error: PlanError | null
  onText: (key: string, text: string) => void
  culilloOf: (line: ProposalLine) => Culillo | null
  onToggleCulillo: (key: string) => void
  // Quitar o cambiar una línea con dueño; undefined = no se ofrece.
  editOf?: (line: ProposalLine) => RowEdit | undefined
}

// Lo que sale del stock por quienes comen lo del plan, con cada cantidad editable: lo de cada persona y lo de la olla.
export function PlanStockCard(props: Props) {
  const { lines, people, textOf, invalid, stock, foods, error, onText, culilloOf, onToggleCulillo, editOf } = props
  const titleId = useId()
  const ref = useRef<HTMLDivElement>(null)
  const labels = lineLabels(lines, people)
  // Cada línea mira el stock que dejan las de antes: lo que gasta una persona ya no está para la siguiente.
  const written = lines.map((line) => ({ ...line, quantity: lineAmount(line, textOf(line)) ?? line.quantity }))
  const stocks = stockPerLine(written, stock, foods)
  const isShort = written.map((line, index) => allocationText(line, stocks[index]).short > 0)
  const shortCount = isShort.filter(Boolean).length
  const [open, setOpen] = useState(false)
  const listId = `${titleId}-list`
  // Plegado se ve solo lo que pide atención: lo que falta, lo mal escrito, lo quitado y los culillos. Lo principal ya
  // está en la tarjeta de cada persona.
  const attention = (line: ProposalLine, index: number) =>
    culilloOf(line) !== null ||
    (line.role !== 'main' && (isShort[index] || invalid.has(line.key) || (editOf?.(line)?.removed ?? false)))
  const shown = (line: ProposalLine, index: number) => open || error !== null || attention(line, index)
  const dishes = lines.filter((line) => line.unit === 'servings').length
  const summary = [
    `${lines.length} ${lines.length === 1 ? 'cosa' : 'cosas'}`,
    ...(dishes > 0 ? [`${dishes} ${dishes === 1 ? 'ración preparada' : 'raciones preparadas'}`] : []),
  ].join(' · ')
  const owners = [...new Set(lines.map((line) => line.owner))]
  const grouped = owners.length > 1

  useEffect(() => {
    if (!error) return
    const target = ref.current?.querySelector<HTMLElement>('input[aria-invalid="true"]')
    target?.focus()
    target?.scrollIntoView?.({ block: 'center' })
  }, [error])

  const row = (line: ProposalLine, index: number) => (
    <LineRow
      key={line.key}
      line={line}
      food={'foodId' in line.target ? foods.get(line.target.foodId) : undefined}
      label={labels.get(line.key)}
      text={textOf(line)}
      onChange={(text) => onText(line.key, text)}
      stock={stocks[index]}
      invalid={invalid.has(line.key)}
      culillo={culilloOf(line)}
      onToggleCulillo={() => onToggleCulillo(line.key)}
      readOnly={line.role === 'main'}
      edit={editOf?.(line)}
    />
  )

  const hiddenCount = lines.filter((line, index) => !shown(line, index)).length
  return (
    <Card ref={ref} role="group" aria-labelledby={titleId}>
      <div className="flex flex-col gap-1">
        <div className="flex items-start justify-between gap-2">
          <CardTitle id={titleId}>Sale del stock</CardTitle>
          {shortCount > 0 && (
            <Badge role="status" variant="warning">
              <TriangleAlert strokeWidth={1.9} aria-hidden />
              Faltan {shortCount}
            </Badge>
          )}
        </div>
        <p className="text-label font-normal text-muted-foreground">{summary}</p>
      </div>
      {lines.some((line) => line.role === 'main') && (
        <p className="text-label font-normal text-muted-foreground">Lo principal se cambia arriba, en la tarjeta de cada persona.</p>
      )}
      <div id={listId} className="flex flex-col gap-1">
        {owners.map((owner) => {
          const person = people.find((item) => item.member.userId === owner)
          const headingId = `${titleId}-${owner ?? 'meal'}`
          if (!lines.some((line, index) => line.owner === owner && shown(line, index))) return null
          return (
            <div key={owner ?? 'meal'} className="flex flex-col">
              {grouped && (
                <h3 id={headingId} className="pt-1 text-body font-[650]">
                  {person ? <PersonDot name={person.member.displayName} person={person.person} /> : POT_TITLE}
                </h3>
              )}
              <ul className="flex flex-col divide-y divide-border" aria-labelledby={grouped ? headingId : undefined}>
                {lines.map((line, index) => (line.owner === owner && shown(line, index) ? row(line, index) : null))}
              </ul>
            </div>
          )
        })}
      </div>
      {(hiddenCount > 0 || open) && error === null && (
        <button
          type="button"
          aria-expanded={open}
          aria-controls={listId}
          className="flex min-h-11 items-center justify-between text-body font-[650] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-solid focus-visible:outline-ring"
          onClick={() => setOpen((current) => !current)}
        >
          {open ? 'Ver solo lo que falta' : `Ver todo lo que sale (${lines.length})`}
          <ChevronDown className={open ? 'size-5 rotate-180' : 'size-5'} strokeWidth={1.9} aria-hidden />
        </button>
      )}
      {error && (
        <p role="alert" className="text-body text-destructive">
          {error.message}
        </p>
      )}
    </Card>
  )
}
