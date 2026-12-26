import { TriangleAlert } from 'lucide-react'
import { useEffect, useId, useMemo, useRef } from 'react'
import { Link, useNavigate } from 'react-router'
import { BackLink } from '@/components/BackLink'
import { Field } from '@/components/Field'
import { LeaveGuard } from '@/components/LeaveGuard'
import { PageHeader } from '@/components/PageHeader'
import { Segmented } from '@/components/Segmented'
import { StickySaveBar } from '@/components/StickySaveBar'
import { Button } from '@/components/ui/button'
import { Card, CardDescription, CardTitle } from '@/components/ui/card'
import { formatDecimal } from '@/lib/decimal'
import { mealWithArticle, mealWithDe } from '@/lib/dietLabels'
import { EXTRA_NAME_MAX, extraDateKind, extraDateNotice, slotPosition } from '@/lib/extraMeals'
import { mealTimeOf } from '@/lib/mealSchedule'
import { cn } from '@/lib/utils'
import { QuickFoodForm } from '@/pages/catalog/QuickFoodForm'
import { useNewFood } from '@/pages/catalog/useNewFood'
import { quickFoodDraft } from '@/lib/foods'
import { todayPath, type DayScope } from '@/routes/paths'
import { ExtraDayPreview, ExtraStockCard } from './ExtraDayPreview'
import { ExtraPersonCard } from './ExtraPersonCard'
import { formatExtraDay, timeText } from './extraMealView'
import { useExtraMealForm, type ExtraForm, type ReadyDay } from './useExtraMealForm'
import type { ExtraMeal } from '@/lib/extraMeals'
import type { MealTimes } from '@/lib/mealSchedule'

type Props = {
  householdId: string
  day: ReadyDay
  date: string
  editing: ExtraMeal | null
  userId: string | null
  times: MealTimes
  scope: DayScope
}

const HEADING = 'text-section px-0.5'

// «Fuera de casa»: un interruptor de 44 px de alto con su explicación debajo del título.
function AwaySwitch({ checked, onChange }: { checked: boolean; onChange: (checked: boolean) => void }) {
  const id = useId()
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-labelledby={`${id}-label`}
      aria-describedby={`${id}-hint`}
      onClick={() => onChange(!checked)}
      className="flex min-h-11 w-full items-center gap-3 rounded-inner text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-solid focus-visible:outline-ring"
    >
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span id={`${id}-label`} className="text-body font-[650]">
          Fuera de casa
        </span>
        <span id={`${id}-hint`} className="text-label font-normal text-muted-foreground">
          Se escribe qué se comió y no sale nada del stock.
        </span>
      </span>
      <span aria-hidden className={cn('relative h-[26px] w-11 shrink-0 rounded-full transition-colors motion-reduce:transition-none', checked ? 'bg-primary' : 'bg-field-border')}>
        <span
          className={cn(
            'absolute top-[3px] size-5 rounded-full transition-[left] motion-reduce:transition-none',
            checked ? 'left-[21px] bg-primary-foreground' : 'left-[3px] bg-card',
          )}
        />
      </span>
    </button>
  )
}

// Dónde cae la comida en el día: «Va entre la comida (14:00) y la merienda (18:00).»
function placement(time: string, date: string, form: ExtraForm, meals: ReadyDay['menu']): string | null {
  if (meals.length === 0 || !/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) return null
  const order = meals.map((entry) => entry.meal)
  const index = slotPosition(time, order, date, form.times)
  const at = (position: number) => `(${timeText(mealTimeOf(form.times, order[position], date))})`
  if (index === 0) return `Va antes ${mealWithDe(order[0])} ${at(0)}.`
  if (index === order.length) return `Va después ${mealWithDe(order[order.length - 1])} ${at(order.length - 1)}.`
  return `Va entre ${mealWithArticle(order[index - 1])} ${at(index - 1)} y ${mealWithArticle(order[index])} ${at(index)}.`
}

// Lo que se ve tras guardar cuando hubo algo que decir: lo que faltaba en casa o que no se pudo marcar como hecha.
function SavedNotice({ form, day, back }: { form: ExtraForm; day: ReadyDay; back: string }) {
  const { outcome } = form
  if (!outcome) return null
  const name = (userId: string) => day.people.find((person) => person.member.userId === userId)?.member.displayName ?? ''
  const several = new Set(outcome.missing.map((line) => line.userId)).size > 1
  return (
    <Card role="status">
      <CardTitle>Comida apuntada</CardTitle>
      {outcome.confirmed && <CardDescription>Se ha marcado como hecha y ha salido del stock lo que había.</CardDescription>}
      {outcome.confirmError && (
        <p className="flex items-start gap-2 rounded-inner bg-warning-soft p-2.5 text-body text-warning-foreground">
          <TriangleAlert className="mt-0.5 size-5 shrink-0" strokeWidth={1.9} aria-hidden />
          <span>{outcome.confirmError}</span>
        </p>
      )}
      {outcome.missing.length > 0 && (
        <div className="flex flex-col gap-1 rounded-inner bg-warning-soft p-2.5 text-body text-warning-foreground">
          <p className="flex items-start gap-2">
            <TriangleAlert className="mt-0.5 size-5 shrink-0" strokeWidth={1.9} aria-hidden />
            <span>No había en casa:</span>
          </p>
          <ul className="flex flex-col pl-7">
            {outcome.missing.map((line) => (
              <li key={`${line.userId}-${line.foodId}`} className="break-words tabular-nums">
                {form.foods.get(line.foodId)?.name ?? 'Alimento'} · {formatDecimal(line.quantity, 0)} g{several ? ` (${name(line.userId)})` : ''}
              </li>
            ))}
          </ul>
        </div>
      )}
      <Button asChild className="w-full">
        <Link to={back}>Volver a Hoy</Link>
      </Button>
    </Card>
  )
}

export function ExtraMealForm({ householdId, day, date, editing, userId, times, scope }: Props) {
  const form = useExtraMealForm({ householdId, day, date, editing, userId, times })
  const navigate = useNavigate()
  const root = useRef<HTMLDivElement>(null)
  const uid = useId()
  const { state, errors, outcome } = form
  // Guardar vuelve al día de la comida; cancelar, al que se miraba.
  const back = todayPath(state.date, form.today, undefined, scope)
  const cancelTo = todayPath(date, form.today, undefined, scope)
  const newFood = useNewFood(householdId, { onFood: form.addCreatedFood, onCreated: (key, food) => form.addFood(key, food.id), onClose: () => undefined })
  const choices = useMemo(
    () => [...form.foods.values()].filter((food) => !food.household).sort((a, b) => a.name.localeCompare(b.name, 'es')),
    [form.foods],
  )

  // Con algo que decir tras guardar, se queda en la pantalla; si no, vuelve a «Hoy» en el día de la comida.
  const clean = outcome !== null && outcome.missing.length === 0 && outcome.confirmError === null
  useEffect(() => {
    if (clean) navigate(back, { replace: true })
  }, [clean, navigate, back])

  // Con errores, el foco va al primer campo mal; si no es un campo, se lleva el aviso a la vista.
  useEffect(() => {
    if (errors.length === 0) return
    const field = root.current?.querySelector<HTMLElement>('[aria-invalid="true"]')
    if (field) field.focus()
    else root.current?.querySelector('[role="alert"]')?.scrollIntoView?.({ block: 'center' })
  }, [errors])

  // Tras guardar (`outcome`) ya no hay nada que perder.
  const leaveGuard = <LeaveGuard when={() => form.dirty && outcome === null} question="¿Salir sin guardar la comida?" />

  if (newFood.creating) {
    return (
      <>
        <QuickFoodForm
          initial={quickFoodDraft({ name: newFood.prefill.name, mercadonaProduct: newFood.prefill.product ?? null, skipNameSearch: newFood.prefill.manual })}
          backLabel="Volver a la comida"
          context="Para la comida puntual"
          busy={newFood.busy}
          error={newFood.error}
          onSubmit={(_, input) => void newFood.save(input)}
          onCancel={newFood.cancel}
        />
        {leaveGuard}
      </>
    )
  }

  const message = (field: string) => errors.find((error) => error.field === field && error.userId === undefined)?.message
  const nameError = message('name')
  const dateError = message('date')
  const timeError = message('time')
  const peopleError = message('people')
  const people = day.people
  const me = people.find((person) => person.member.userId === userId)
  const names = (ids: string[]) => people.filter((person) => ids.includes(person.member.userId)).map((person) => person.member.displayName)
  const selectedKey = state.selected.length === people.length ? 'all' : me && state.selected.length === 1 && state.selected[0] === userId ? 'me' : 'other'
  const whoOptions = [
    ...(me ? [{ value: 'me', label: 'Solo yo' }] : []),
    ...(selectedKey === 'other' ? [{ value: 'other', label: `Solo ${names(state.selected).join(' y ')}` }] : []),
    { value: 'all', label: people.length > 2 ? 'Todos' : names(form.everyone).join(' y ') },
  ]
  const pickWho = (value: string) => {
    if (value === 'me' && userId) form.setSelected([userId])
    else if (value === 'all') form.setSelected(form.everyone)
  }
  const sources = state.selected.map((id) => form.effectiveMode(state.people[id]))
  const notice = extraDateNotice(state.date, form.today, sources)
  const kind = extraDateKind(state.date, form.today)
  const where = placement(state.time, state.date, form, day.menu)
  const title = editing ? 'Editar comida' : 'Nueva comida'
  const submitLabel = form.busy ? 'Guardando…' : editing ? 'Guardar cambios' : 'Añadir comida'

  if (outcome && !clean) {
    return (
      <>
        <PageHeader title={title} subtitle={formatExtraDay(date)} focusOnMount />
        <SavedNotice form={form} day={day} back={back} />
      </>
    )
  }

  return (
    <div ref={root} className="flex flex-col gap-3">
      <BackLink to={cancelTo} label="Hoy" />
      <PageHeader title={title} subtitle={formatExtraDay(date)} focusOnMount />
      <h2 className={HEADING}>Cuándo</h2>
      <Card>
        <Field
          label="Nombre (opcional)"
          value={state.name}
          maxLength={EXTRA_NAME_MAX}
          autoComplete="off"
          placeholder="Por ejemplo, «Merienda de cumpleaños»"
          errorId={nameError ? `${uid}-name` : undefined}
          onChange={(event) => form.setName(event.target.value)}
        />
        {nameError && (
          <p id={`${uid}-name`} role="alert" className="text-body text-destructive">
            {nameError}
          </p>
        )}
        <div className="grid grid-cols-2 gap-2">
          <Field
            label="Fecha"
            type="date"
            value={state.date}
            errorId={dateError ? `${uid}-date` : undefined}
            onChange={(event) => form.setDate(event.target.value)}
          />
          <Field
            label="Hora"
            type="time"
            value={state.time}
            errorId={timeError ? `${uid}-time` : undefined}
            onChange={(event) => form.setTime(event.target.value)}
          />
        </div>
        {dateError && (
          <p id={`${uid}-date`} role="alert" className="text-body text-destructive">
            {dateError}
          </p>
        )}
        {timeError && (
          <p id={`${uid}-time`} role="alert" className="text-body text-destructive">
            {timeError}
          </p>
        )}
        {where && <p className="text-label font-normal text-muted-foreground">{where}</p>}
        <div className="-mx-3.5 border-t border-border" />
        <AwaySwitch checked={state.away} onChange={form.setAway} />
      </Card>

      {people.length > 1 && (
        <>
          <h2 className={HEADING}>Para quién</h2>
          <Segmented label="Para quién" options={whoOptions} value={selectedKey} onChange={pickWho} />
          {peopleError && (
            <p role="alert" className="text-body text-destructive">
              {peopleError}
            </p>
          )}
        </>
      )}

      <h2 className={HEADING}>Qué se come</h2>
      {people
        .filter((person) => state.selected.includes(person.member.userId))
        .map((person) => (
          <ExtraPersonCard
            key={person.member.userId}
            form={form}
            person={person}
            first={person.member.userId === userId || people.length === 1}
            choices={choices}
            householdId={householdId}
            onCreateFood={(prefill) => newFood.start(person.member.userId, prefill)}
          />
        ))}

      <ExtraDayPreview rows={form.preview} userId={userId} />
      <ExtraStockCard form={form} day={day} />
      {notice && (
        <p
          className={cn(
            'flex items-start gap-2 rounded-inner p-2.5 text-body',
            kind === 'past' ? 'bg-warning-soft text-warning-foreground' : 'bg-secondary',
          )}
        >
          {kind === 'past' && <TriangleAlert className="mt-0.5 size-5 shrink-0" strokeWidth={1.9} aria-hidden />}
          <span>{notice}</span>
        </p>
      )}

      <StickySaveBar>
        {form.saveError && (
          <p role="alert" className="text-body text-destructive">
            {form.saveError}
          </p>
        )}
        <Button type="button" className="w-full" disabled={form.busy} onClick={() => void form.submit()}>
          {submitLabel}
        </Button>
        <Button asChild variant="ghost" className="w-full">
          <Link to={cancelTo}>Cancelar</Link>
        </Button>
      </StickySaveBar>
      {leaveGuard}
    </div>
  )
}
