import { ChevronDown, MapPin, Package, PencilLine, TriangleAlert, Utensils } from 'lucide-react'
import { Fragment, useId, useState } from 'react'
import { PersonDot } from '@/components/PersonDot'
import { FloatingNotice } from '@/components/FloatingNotice'
import { RowMenu, type RowMenuItem } from '@/components/RowMenu'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { formatDecimal } from '@/lib/decimal'
import { EXTRA_AWAY_TAG, EXTRA_TAG, extraDateKind, type ExtraMeal, type ExtraMealPerson } from '@/lib/extraMeals'
import { confirmExtraMeal, deleteExtraMeal, undoExtraMeal } from '@/lib/extraMealsApi'
import type { Catalog } from '@/lib/dayPortions'
import type { Macros } from '@/lib/nutrition'
import { cn } from '@/lib/utils'
import { namesText } from '@/lib/mealConfirmationText'
import { extraMealPath, type DayScope } from '@/routes/paths'
import { extraCardTitle, timeText } from './extraMealView'
import { MacroParts } from './MacroParts'
import { Quantity } from './Quantity'
import { UneatenLine, UneatenSeal } from './Uneaten'
import type { DayPerson } from './useDayPortions'

type Props = {
  extra: ExtraMeal
  // Quienes se ven («Mi día»: quien mira; «Casa»: todos); la tarjeta solo habla de ellos.
  people: DayPerson[]
  catalog: Catalog
  householdId: string
  // Hoy: una puntual de un día futuro no se confirma.
  today: string
  isNow: boolean
  scope: DayScope
  // Se cambió algo (confirmar, deshacer, borrar): «Hoy» recarga el día.
  onChanged: () => void
}

const SOFT_COLOR = { 1: 'bg-person-1/15 text-person-1', 2: 'bg-person-2/15 text-person-2' } as const

const kcalText = (macros: Macros | null, estimated: boolean) =>
  macros ? `${formatDecimal(macros.kcal, 0)} kcal${estimated ? ' estimadas' : ''}` : null

// «412 kcal · P 11 · H 52 · G 17»; con estimación, «≈ 640 kcal estimadas · …».
function MacrosLine({ macros, estimated }: { macros: Macros; estimated: boolean }) {
  return (
    <small className="text-label font-normal tabular-nums text-muted-foreground">
      {estimated ? (
        <b className="font-[650] text-foreground">≈ {formatDecimal(macros.kcal, 0)} kcal estimadas</b>
      ) : (
        `${formatDecimal(macros.kcal, 0)} kcal`
      )}
      {[
        ['P', macros.protein],
        ['H', macros.carbs],
        ['G', macros.fat],
      ].map(([letter, value]) => (
        <Fragment key={letter}>
          {' · '}
          {letter} {formatDecimal(Number(value), 0)}
        </Fragment>
      ))}
    </small>
  )
}

type PanelProps = { person: ExtraMealPerson; dayPerson: DayPerson; catalog: Catalog; withTag: boolean }

// Lo que lleva una persona, pendiente: sus alimentos con gramos o lo que escribió con sus cifras.
function PersonPanel({ person, dayPerson, catalog, withTag }: PanelProps) {
  const estimated = person.source === 'estimate'
  const text = person.estimate?.text ?? null
  return (
    <div role="group" aria-label={dayPerson.member.displayName} className="flex min-w-0 flex-col gap-1.5 rounded-inner bg-secondary p-2.5">
      <PersonDot name={dayPerson.member.displayName} person={dayPerson.person} />
      {estimated ? (
        <>
          {withTag && (
            <Badge className="self-start bg-card">
              <PencilLine strokeWidth={1.9} aria-hidden />
              Estimado
            </Badge>
          )}
          <span className={cn('text-body break-words', withTag && 'line-clamp-2')}>{text ?? 'A ojo'}</span>
        </>
      ) : (
        person.items.map((item) => (
          <div key={item.foodId} className="flex items-baseline justify-between gap-1">
            <span className="min-w-0 text-body break-words">{catalog.foods.get(item.foodId)?.name ?? 'Alimento'}</span>
            <Quantity grams={item.grams} units={null} unitName={null} />
          </div>
        ))
      )}
      {person.macros && <MacrosLine macros={person.macros} estimated={estimated} />}
    </div>
  )
}

// De dónde sale lo de esta comida, en una línea.
function originText(people: ExtraMealPerson[], names: Map<string, string>, future: boolean): { icon: typeof Package; text: string } {
  const foods = people.filter((person) => person.source === 'foods')
  if (foods.length === 0) return { icon: PencilLine, text: 'Estimado: no sale nada del stock.' }
  const verb = future ? 'Entra en la lista de la compra' : 'Sale del stock al confirmar'
  if (foods.length === people.length) return { icon: Package, text: `${verb}.` }
  const of = (list: ExtraMealPerson[]) => list.map((person) => names.get(person.userId) ?? '').join(' y ')
  const rest = people.filter((person) => person.source !== 'foods')
  return {
    icon: Package,
    text: future ? `Entra en la compra lo de ${of(foods)} · lo de ${of(rest)} es estimado.` : `Sale del stock lo de ${of(foods)} · lo de ${of(rest)} es estimado.`,
  }
}

function deleteText(extra: ExtraMeal): string {
  const confirmed = extra.people.filter((person) => person.confirmedAt !== null)
  if (confirmed.some((person) => person.source === 'foods')) return 'Se quita del día y lo que salió vuelve al stock.'
  if (confirmed.length > 0) return 'Se quita del día. Era estimada: no salió nada del stock.'
  return 'Se quita del día.'
}

// La comida puntual en «Hoy» (fase 48): un hueco con su hora entre las comidas del plan. Pendiente se confirma a mano con
// «He comido esto»; confirmada, una fila por persona con su origen. Nunca ofrece «Comí otra cosa» ni «Comí fuera».
export function ExtraMealCard({ extra, people, catalog, householdId, today, isNow, scope, onChanged }: Props) {
  const titleId = useId()
  const bodyId = useId()
  const [open, setOpen] = useState(isNow)
  const [deleting, setDeleting] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [missing, setMissing] = useState<string | null>(null)
  // Lo recién confirmado, para poder deshacerlo de un toque.
  const [justConfirmed, setJustConfirmed] = useState<string[] | null>(null)

  const shownIds = new Set(people.map((item) => item.member.userId))
  const byId = new Map(people.map((item) => [item.member.userId, item]))
  const names = new Map(people.map((item) => [item.member.userId, item.member.displayName]))
  const shown = extra.people.filter((person) => shownIds.has(person.userId))
  const confirmed = shown.filter((person) => person.confirmedAt !== null)
  const pending = shown.filter((person) => person.confirmedAt === null)
  const finished = pending.length === 0
  const future = extraDateKind(extra.date, today) === 'future'
  const { title, fromText } = extraCardTitle(extra)
  const expanded = !finished && open
  // En «Casa», una puntual de una sola persona lo dice.
  const soloLabel = people.length > 1 && extra.people.length === 1 ? byId.get(extra.people[0].userId) : undefined
  // Fuera y ya apuntada: terminada como una comida del plan comida fuera (mismo sello, misma línea, mismo resumen).
  const awayDone = extra.away && finished && confirmed.length > 0
  const editable = extra.people.every((person) => person.confirmedAt === null)

  const run = async (action: () => Promise<{ error: { message: string } | null }>, after?: () => void) => {
    if (busy) return
    setBusy(true)
    setError(null)
    const result = await action()
    setBusy(false)
    if (result.error) {
      setError(result.error.message)
      return
    }
    after?.()
    onChanged()
  }

  const confirm = () => {
    // Quien se ve y falta: con una sola persona se confirma a ella; con varias, a todas las pendientes.
    const person = pending.length === 1 ? pending[0].userId : null
    return run(
      async () => {
        const result = await confirmExtraMeal(householdId, extra.id, person)
        if (!result.error && result.data.length > 0) {
          setMissing(result.data.map((line) => catalog.foods.get(line.foodId)?.name ?? 'Alimento').join(', '))
        }
        return result
      },
      () => {
        setOpen(false)
        setJustConfirmed(pending.map((item) => item.userId))
      },
    )
  }

  const undoConfirm = (ids: string[]) => {
    setJustConfirmed(null)
    setMissing(null)
    return run(async () => {
      for (const id of ids) {
        const result = await undoExtraMeal(householdId, extra.id, id)
        if (result.error) return result
      }
      return { error: null }
    })
  }

  const several = confirmed.length > 1
  const items: RowMenuItem[] = [
    ...(editable ? [{ label: 'Editar comida', srName: '', to: extraMealPath({ date: extra.date, edit: extra.id, scope }) }] : []),
    ...confirmed.map((person): RowMenuItem => {
      const name = names.get(person.userId) ?? ''
      return {
        label: several ? `Deshacer lo de ${name}` : 'Deshacer',
        srName: '',
        onSelect: () => void run(() => undoExtraMeal(householdId, extra.id, person.userId)),
      }
    }),
    { label: 'Borrar comida', srName: '', destructive: true, onSelect: () => setDeleting(true) },
  ]

  const tag = (className?: string) => (
    <>
      <Badge className={className}>{EXTRA_TAG}</Badge>
      {extra.away && !awayDone && (
        <Badge className={className}>
          <MapPin strokeWidth={1.9} aria-hidden />
          {EXTRA_AWAY_TAG}
        </Badge>
      )}
    </>
  )
  const label = (
    <span className="flex flex-wrap items-center gap-x-1.5 gap-y-1 text-label tabular-nums text-muted-foreground">
      <span>{timeText(extra.time)}</span>
      {isNow && <span className="text-primary">· Ahora</span>}
      {tag(finished ? 'bg-card' : undefined)}
      {soloLabel && (
        <span className="inline-flex items-center gap-1.5 font-[650]">
          · Solo <PersonDot name={soloLabel.member.displayName} person={soloLabel.person} />
        </span>
      )}
    </span>
  )
  const heading = (
    <span className="flex min-w-0 flex-1 flex-col gap-0.5">
      {label}
      <span
        id={titleId}
        className={cn('min-w-0 break-words', expanded ? 'text-[19px] leading-tight font-bold' : 'line-clamp-2 text-body font-[650]')}
      >
        {title}
      </span>
      {awayDone && (
        <UneatenLine
          kind="away"
          text={`${namesText(confirmed.map((person) => names.get(person.userId) ?? ''))} · ${
            confirmed.every((person) => person.source === 'estimate') ? 'no sale del stock' : 'sale del stock'
          }`}
        />
      )}
      {future && !expanded && (
        <small className="text-label font-normal text-muted-foreground">
          {shown.map((person) => names.get(person.userId)).join(' y ')} · se apunta ese día
        </small>
      )}
    </span>
  )

  const origin = originText(pending, names, future)
  const OriginIcon = origin.icon
  const columns = pending.length > 1 ? 'grid-cols-2' : 'grid-cols-1'
  const hasPanel = !deleting && expanded

  return (
    <article
      aria-labelledby={titleId}
      data-extra-meal={extra.id}
      className={cn(
        'flex flex-col gap-2.5 rounded-card p-3.5',
        finished ? 'bg-secondary dark:ring-1 dark:ring-border' : 'bg-card dark:ring-1 dark:ring-border',
        isNow ? 'shadow-ahora' : finished ? 'shadow-none' : 'shadow-recipiente',
      )}
    >
      <div className="flex items-start gap-1">
        {finished ? (
          <div className="flex min-h-11 min-w-0 flex-1 items-center gap-3">
            {awayDone && <UneatenSeal kind="away" />}
            {heading}
          </div>
        ) : (
          <button
            type="button"
            aria-expanded={expanded}
            aria-controls={expanded ? bodyId : undefined}
            onClick={() => setOpen((value) => !value)}
            className="flex min-h-11 min-w-0 flex-1 items-center gap-3 rounded-inner text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-solid focus-visible:outline-ring"
          >
            {heading}
            <ChevronDown
              className={cn('size-5 shrink-0 text-muted-foreground transition-transform duration-200 motion-reduce:transition-none', expanded && 'rotate-180')}
              strokeWidth={1.9}
              aria-hidden
            />
          </button>
        )}
        <RowMenu name="la comida puntual" label="Más acciones de esta comida" items={items} />
      </div>

      {deleting ? (
        <div role="group" aria-label="Borrar comida" className="flex flex-col gap-2 rounded-inner bg-card p-3">
          <b className="text-body font-[650] break-words">¿Borrar «{title}»?</b>
          <p className="text-label font-normal text-muted-foreground">{deleteText(extra)}</p>
          <div className="grid grid-cols-2 gap-2">
            <Button
              type="button"
              variant="destructive"
              disabled={busy}
              onClick={() => void run(() => deleteExtraMeal(householdId, extra.id), () => setDeleting(false))}
            >
              {busy ? 'Borrando…' : 'Borrar'}
            </Button>
            <Button type="button" variant="outline" disabled={busy} onClick={() => setDeleting(false)}>
              Cancelar
            </Button>
          </div>
        </div>
      ) : awayDone ? (
        <ul className="flex flex-col gap-1">
          {confirmed.map((person) => {
            const dayPerson = byId.get(person.userId)
            if (!dayPerson) return null
            const estimated = person.source === 'estimate'
            const kcal = kcalText(person.macros, estimated)
            const text = estimated && !fromText ? person.estimate?.text : null
            return (
              <li key={person.userId} className="flex flex-col">
                <span className="flex flex-wrap items-center gap-x-1.5 text-body tabular-nums text-muted-foreground">
                  {confirmed.length > 1 && (
                    <>
                      <PersonDot name={dayPerson.member.displayName} person={dayPerson.person} />
                      <span aria-hidden>·</span>
                    </>
                  )}
                  {kcal && <span className={cn('whitespace-nowrap', estimated && 'font-bold text-foreground')}>{kcal}</span>}
                  {estimated && person.macros && (
                    <>
                      {' '}
                      <MacroParts macros={person.macros} />
                    </>
                  )}
                </span>
                {text && <span className="text-label font-normal break-words text-muted-foreground">{text}</span>}
              </li>
            )
          })}
        </ul>
      ) : (
        confirmed.length > 0 && (
          <div>
            <span className="sr-only">Confirmada</span>
            <ul className="flex flex-col gap-2">
              {confirmed.map((person) => {
                const dayPerson = byId.get(person.userId)
                if (!dayPerson) return null
                const Icon = extra.away ? MapPin : Utensils
                const estimated = person.source === 'estimate'
                const kcal = kcalText(person.macros, estimated)
                const text = estimated && !fromText ? person.estimate?.text : null
                return (
                  <li key={person.userId} className="flex items-start gap-2">
                    <span className={cn('flex size-7 shrink-0 items-center justify-center rounded-full', SOFT_COLOR[dayPerson.person])}>
                      <Icon className="size-4" strokeWidth={2.2} aria-hidden />
                    </span>
                    <span className="flex min-w-0 flex-col">
                      <span className="text-body tabular-nums text-muted-foreground">
                        <span className="font-[650] text-foreground">{dayPerson.member.displayName}</span>
                        {'\u00a0· '}
                        {extra.away ? 'fuera' : 'comió'}
                        {kcal && (
                          <>
                            {'\u00a0· '}
                            <span className={cn('whitespace-nowrap', estimated && 'font-bold text-foreground')}>{kcal}</span>
                            {estimated && person.macros && (
                              <>
                                {'\u2002'}
                                <MacroParts macros={person.macros} />
                              </>
                            )}
                          </>
                        )}
                      </span>
                      {text && <span className="text-label font-normal break-words text-muted-foreground">{text}</span>}
                    </span>
                  </li>
                )
              })}
            </ul>
          </div>
        )
      )}

      {hasPanel && (
        <div id={bodyId} className="flex flex-col gap-2.5">
          <div className={cn('grid gap-2', columns)}>
            {pending.map((person) => {
              const dayPerson = byId.get(person.userId)
              return dayPerson ? (
                <PersonPanel key={person.userId} person={person} dayPerson={dayPerson} catalog={catalog} withTag={pending.length > 1} />
              ) : null
            })}
          </div>
          <p className="flex items-start gap-2 text-label font-normal text-muted-foreground">
            <OriginIcon className="mt-0.5 size-4 shrink-0" strokeWidth={1.9} aria-hidden />
            {origin.text}
          </p>
          {future ? (
            <p className="text-label font-normal text-muted-foreground">Se podrá marcar como hecha ese día.</p>
          ) : (
            <Button type="button" className="min-h-11 w-full" disabled={busy} onClick={() => void confirm()}>
              <Utensils aria-hidden />
              {busy ? 'Confirmando…' : pending.length > 1 ? 'Hemos comido esto' : 'He comido esto'}
            </Button>
          )}
        </div>
      )}

      {missing && (
        <p role="status" className="flex items-start gap-2 rounded-inner bg-warning-soft p-2.5 text-body text-warning-foreground">
          <TriangleAlert className="mt-0.5 size-5 shrink-0" strokeWidth={1.9} aria-hidden />
          <span className="min-w-0 break-words">No había en casa: {missing}.</span>
        </p>
      )}
      {error && (
        <p role="alert" className="text-body text-destructive">
          {error}
        </p>
      )}
      {justConfirmed && (
        <FloatingNotice
          className="static"
          message={extra.away ? 'Apuntada.' : 'Apuntada. Sale del stock.'}
          onDismiss={() => setJustConfirmed(null)}
          onUndo={() => void undoConfirm(justConfirmed)}
        />
      )}
    </article>
  )
}
