import { Package, PencilLine, TriangleAlert, Utensils } from 'lucide-react'
import { useId, useState } from 'react'
import { FloatingNotice } from '@/components/FloatingNotice'
import { Notice } from '@/components/Notice'
import { RowMenu, type RowMenuItem } from '@/components/RowMenu'
import { Button } from '@/components/ui/button'
import { EXTRA_TAG, extraDateKind, type ExtraMeal, type ExtraMealPerson } from '@/lib/extraMeals'
import { confirmExtraMeal, deleteExtraMeal, undoExtraMeal } from '@/lib/extraMealsApi'
import type { Catalog } from '@/lib/dayPortions'
import { cn } from '@/lib/utils'
import { extraMealPath, type DayScope } from '@/routes/paths'
import { ExtraPanel } from './ExtraPanel'
import { extraState } from './extraMealRows'
import { extraCardTitle, timeText } from './extraMealView'
import { MEAL_NOTICE_CLASS } from './mealNoticeClass'
import { MealToggle } from './MealToggle'
import { PersonCircle } from './PersonCircle'
import { PersonRows } from './PersonRows'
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
// «He comido esto»; plegada, una fila por persona con su círculo. Nunca ofrece «Comí otra cosa» ni «Comí fuera».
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
  const title = extraCardTitle(extra)
  const mine = scope === 'mine'
  // En «Casa», una puntual de una sola persona es su única fila.
  const solo = people.length > 1 && extra.people.length === 1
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

  const rows = shown.flatMap((person) => {
    const dayPerson = byId.get(person.userId)
    if (!dayPerson) return []
    const { userId, displayName } = dayPerson.member
    return [{ userId, name: displayName, person: dayPerson.person, state: extraState(person, extra.away, mine) }]
  })
  const showRows = confirmed.length > 0 || extra.away || solo

  // En «Casa», cada persona en su línea del menú; debajo, lo de toda la comida.
  const items: RowMenuItem[] = [
    ...confirmed.map((person): RowMenuItem => {
      const dayPerson = byId.get(person.userId) as DayPerson
      const several = people.length > 1
      return {
        label: 'Deshacer',
        srName: several ? `lo de ${dayPerson.member.displayName}` : '',
        ...(several && {
          group: {
            id: person.userId,
            label: dayPerson.member.displayName,
            icon: <PersonCircle person={dayPerson.person} kind={extraState(person, extra.away, mine).kind} />,
          },
        }),
        onSelect: () => void run(() => undoExtraMeal(householdId, extra.id, person.userId)),
      }
    }),
    ...(editable ? [{ label: 'Editar comida', srName: '', to: extraMealPath({ date: extra.date, edit: extra.id, scope }) }] : []),
    { label: 'Borrar comida', srName: '', destructive: true, onSelect: () => setDeleting(true) },
  ]

  const origin = originText(pending, names, future)
  const OriginIcon = origin.icon

  return (
    <article
      aria-labelledby={titleId}
      data-extra-meal={extra.id}
      className={cn(
        'relative flex flex-col gap-2.5 rounded-card p-3.5',
        finished ? 'bg-secondary dark:ring-1 dark:ring-border' : 'bg-card dark:ring-1 dark:ring-border',
        isNow ? 'shadow-ahora' : finished ? 'shadow-none' : 'shadow-recipiente',
      )}
    >
      {finished && <span className="sr-only">Confirmada</span>}
      <MealToggle
        expanded={open}
        label={`${EXTRA_TAG} · ${timeText(extra.time)}`}
        isNow={isNow}
        title={title}
        titleId={titleId}
        controls={bodyId}
        onToggle={() => setOpen((value) => !value)}
        menu={<RowMenu name="la comida puntual" label="Más acciones de esta comida" items={items} />}
      />

      {deleting && (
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
      )}
      {!deleting && !open && showRows && <PersonRows rows={rows} mine={mine} />}

      {!deleting && open && (
        <div id={bodyId} className="flex flex-col gap-2.5">
          <div className={cn('grid gap-2', shown.length > 1 ? 'grid-cols-2' : 'grid-cols-1')}>
            {shown.map((person) => {
              const dayPerson = byId.get(person.userId)
              return dayPerson ? (
                <ExtraPanel
                  key={person.userId}
                  person={person}
                  dayPerson={dayPerson}
                  state={extraState(person, extra.away, mine)}
                  catalog={catalog}
                  title={title}
                  mine={mine}
                  tinted={finished}
                />
              ) : null
            })}
          </div>
          {!finished && (
            <>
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
            </>
          )}
        </div>
      )}

      {missing && (
        <div role="status" data-meal-notice className={MEAL_NOTICE_CLASS}>
          <Notice icon={TriangleAlert} onCard={finished} title={`No había en casa: ${missing}.`} />
        </div>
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
