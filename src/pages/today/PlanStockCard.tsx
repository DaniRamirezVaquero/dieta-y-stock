import { ArrowUp, ChevronDown, TriangleAlert, Undo2 } from 'lucide-react'
import { useEffect, useId, useRef, useState } from 'react'
import { PersonDot } from '@/components/PersonDot'
import { ScrapQuestion } from '@/components/ScrapQuestion'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardTitle } from '@/components/ui/card'
import type { StorageLocation } from '@/lib/catalogLabels'
import { formatDecimal } from '@/lib/decimal'
import { allocationText, stockPerLine } from '@/lib/mealAllocation'
import type { ProposalLine } from '@/lib/mealConsumption'
import { lineAmount } from '@/lib/mealUnits'
import { LineRow } from './ConsumptionLineRow'
import { lineLabels } from './lineLabels'
import type { RowEdit } from './RowActions'
import type { ScrapAnswer } from './useCulillos'
import type { DayPerson, DayView } from './useDayPortions'

// Un objeto nuevo en cada intento de guardar: así la tarjeta vuelve a llevar el foco aunque el texto se repita.
export type PlanError = { message: string }

const POT_TITLE = 'De la olla'
const PLACE_TEXT: Record<StorageLocation, string> = { fridge: 'en la nevera', freezer: 'en el congelador', pantry: 'en la despensa' }

// Lo que quedaría de un alimento, por lo que se pregunta (issue 420).
export type ScrapAsk = {
  foodId: string
  // La línea que se lleva el resto si ya no queda.
  lineKey: string
  name: string
  taken: number
  grams: number
  location: StorageLocation
  answer: ScrapAnswer | null
}

function ScrapAskPanel({ ask, onAnswer }: { ask: ScrapAsk; onAnswer: (answer: ScrapAnswer | null) => void }) {
  const grams = `${formatDecimal(ask.grams)}\u00a0g`
  const place = PLACE_TEXT[ask.location]
  if (ask.answer === null) {
    return (
      <ScrapQuestion
        title={ask.name}
        fact={`Salen ${formatDecimal(ask.taken)}\u00a0g y quedarían ${grams} ${place}.`}
        question="¿Es así?"
        first={{ label: 'Ya no queda', onClick: () => onAnswer('gone') }}
        second={{ label: 'Sigue ahí', onClick: () => onAnswer('kept') }}
        note="Si no contestas, te lo preguntamos en Pendientes."
        subject={ask.name}
      />
    )
  }
  return (
    <div className="flex items-center gap-1 rounded-inner bg-secondary p-2.5">
      <div role="status" className="flex min-w-0 flex-1 flex-col">
        <span className="text-body font-[650] break-words">{ask.name}</span>
        <p className="text-body tabular-nums">
          {ask.answer === 'gone' ? `Ya no queda. Se quitan los ${grams}; lo comido no cambia.` : `Siguen ${grams} ${place}.`}
        </p>
      </div>
      <Button type="button" variant="ghost" className="shrink-0 text-primary" aria-label={`Deshacer: ${ask.name}`} onClick={() => onAnswer(null)}>
        <Undo2 strokeWidth={1.9} aria-hidden />
        Deshacer
      </Button>
    </div>
  )
}

type Props = {
  lines: ProposalLine[]
  people: DayPerson[]
  textOf: (line: ProposalLine) => string
  invalid: ReadonlySet<string>
  stock: DayView['stock']
  foods: DayView['catalog']['foods']
  error: PlanError | null
  onText: (key: string, text: string) => void
  scraps: ScrapAsk[]
  onScrap: (ask: ScrapAsk, answer: ScrapAnswer | null) => void
  // Quitar o cambiar una línea con dueño; undefined = no se ofrece.
  editOf?: (line: ProposalLine) => RowEdit | undefined
  // Las líneas que tienen campo en la tarjeta de su persona (principales y sueltos sin plato, issue 290):
  // aquí solo se enseñan y a esas se puede subir.
  fieldKeys?: ReadonlySet<string>
  // Antes de subir a un campo: despliega la tarjeta de esa persona.
  onReveal?: (userId: string) => void
}

// Sube al campo de la tarjeta de la persona (`data-main-line` en `MainsEditor`); si está quitado, a su «Deshacer».
function jumpToField(keys: string[]) {
  const row = [...document.querySelectorAll<HTMLElement>('[data-main-line]')].find((item) => keys.includes(item.dataset.mainLine ?? ''))
  const control = row?.querySelector<HTMLElement>('input') ?? row?.querySelector<HTMLElement>('button')
  control?.focus({ preventScroll: true })
  row?.scrollIntoView?.({ block: 'center' })
}

// Lo que sale del stock por quienes comen lo del plan, con cada cantidad editable: lo de cada persona y lo de la olla.
export function PlanStockCard(props: Props) {
  const { lines, people, textOf, invalid, stock, foods, error, onText, scraps, onScrap, editOf, fieldKeys, onReveal } = props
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
  // Lo que ya tiene campo en la tarjeta de su persona: aquí solo se enseña.
  const above = (line: ProposalLine) => line.role === 'main' || (fieldKeys?.has(line.key) ?? false)
  // Plegado se ve solo lo que pide atención: lo que falta, lo mal escrito y lo quitado. De lo que ya está en la
  // tarjeta de cada persona, solo lo que falta (cuenta en «Faltan N»). Las preguntas por restos van arriba, siempre.
  const attention = (line: ProposalLine, index: number) =>
    isShort[index] ||
    (!above(line) && (invalid.has(line.key) || (editOf?.(line)?.removed ?? false)))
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
      readOnly={above(line)}
      edit={above(line) ? undefined : editOf?.(line)}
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
      {scraps.map((ask) => (
        <ScrapAskPanel key={ask.foodId} ask={ask} onAnswer={(answer) => onScrap(ask, answer)} />
      ))}
      <div id={listId} className="flex flex-col gap-4">
        {owners.map((owner) => {
          const person = people.find((item) => item.member.userId === owner)
          const headingId = `${titleId}-${owner ?? 'meal'}`
          const mainTitleId = `${headingId}-main`
          const visible = lines
            .map((line, index) => ({ line, index }))
            .filter(({ line, index }) => line.owner === owner && shown(line, index))
          if (visible.length === 0) return null
          const main = visible.filter(({ line }) => above(line))
          const rest = visible.filter(({ line }) => !above(line))
          const jumpKeys = main.map(({ line }) => line.key).filter((key) => fieldKeys?.has(key))
          // Con plato todo lo de arriba es principal; sin plato son los sueltos de la opción (issue 290).
          const onlyMains = main.every(({ line }) => line.role === 'main')
          return (
            <div key={owner ?? 'meal'} className="flex flex-col">
              {grouped && (
                <h3 id={headingId} className="pt-1 text-body font-[650]">
                  {person ? <PersonDot name={person.member.displayName} person={person.person} /> : POT_TITLE}
                </h3>
              )}
              {main.length > 0 && (
                <div className="mt-1 rounded-inner bg-muted px-3 pb-1.5">
                  <div className="flex min-h-11 items-center justify-between gap-2">
                    <p id={mainTitleId} className="text-label font-[650]">
                      {onlyMains ? 'Lo principal' : 'Se cambia arriba'}
                    </p>
                    {person && jumpKeys.length > 0 && (
                      <button
                        type="button"
                        aria-label={onlyMains ? `Cambiar arriba lo principal de ${person.member.displayName}` : `Cambiar arriba lo de ${person.member.displayName}`}
                        className="inline-flex min-h-11 items-center gap-2 text-body font-[650] text-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-solid focus-visible:outline-ring"
                        onClick={() => {
                          onReveal?.(person.member.userId)
                          jumpToField(jumpKeys)
                        }}
                      >
                        Cambiar arriba
                        <ArrowUp className="size-[18px]" strokeWidth={1.9} aria-hidden />
                      </button>
                    )}
                  </div>
                  <ul
                    className="flex flex-col divide-y divide-border"
                    aria-labelledby={grouped ? `${headingId} ${mainTitleId}` : mainTitleId}
                  >
                    {main.map(({ line, index }) => row(line, index))}
                  </ul>
                </div>
              )}
              {main.length > 0 && rest.length > 0 && <p className="pt-3.5 pb-1 text-label font-[650]">Lo demás se cambia aquí</p>}
              {rest.length > 0 && (
                <ul className="flex flex-col divide-y divide-border" aria-labelledby={grouped ? headingId : undefined}>
                  {rest.map(({ line, index }) => row(line, index))}
                </ul>
              )}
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
