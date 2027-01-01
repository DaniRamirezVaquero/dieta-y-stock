import { CookingPot, Info, Users, X } from 'lucide-react'
import { Dialog } from 'radix-ui'
import { useState } from 'react'
import { ChoiceInput } from '@/components/ChoiceInput'
import { SHEET_MOTION, SHEET_OVERLAY } from '@/components/motion'
import { Segmented } from '@/components/Segmented'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  bringNotes,
  defaultBringDay,
  shortDayRow,
  targetText,
  weekdayName,
  type BringDay,
  type BringNote,
  type BringScope,
} from '@/lib/bringMeal'
import { stockText, type OptionInfo } from '@/lib/planOptionInfo'
import type { PlannedMeal } from '@/lib/planResolve'
import type { PlanPerson } from '@/lib/planWeek'
import type { BatchDish } from '@/lib/planBatches'
import { cn } from '@/lib/utils'

const NOTE_ICON = { info: Info, people: Users, batch: CookingPot } satisfies Record<BringNote['kind'], typeof Info>
const DISABLED_TEXT = { free: 'No hay plato que traer', same: 'Es la misma de hoy' }

type BringSheetProps = {
  open: boolean
  meal: PlannedMeal
  days: BringDay[]
  scope: Exclude<BringScope, null>
  people: PlanPerson[]
  viewerId: string | undefined
  today: string
  optionInfo: Map<string, OptionInfo>
  batchDishId: string | undefined
  dishes: ReadonlyMap<string, BatchDish>
  saving: boolean
  error: string | null
  // `userId` null = para toda la casa.
  onBring: (day: BringDay, userId: string | null) => void
  onClose: () => void
  // Devuelve el foco al «⋯» de la comida.
  onCloseFocus: () => void
}

const capitalize = (text: string) => text.charAt(0).toUpperCase() + text.slice(1)

function DayRow({ day, meal, today, info, checked, onSelect }: {
  day: BringDay
  meal: PlannedMeal
  today: string
  info: OptionInfo | undefined
  checked: boolean
  onSelect: () => void
}) {
  const off = day.disabled !== null
  const same = meal.date === today ? DISABLED_TEXT.same : 'Es la misma de ese día'
  return (
    <label
      className={cn(
        'flex min-h-14 items-start gap-3 rounded-inner px-3 py-2 transition-colors duration-150 motion-reduce:transition-none',
        checked && 'bg-secondary',
        off && 'text-muted-foreground',
      )}
    >
      <span className="w-13 shrink-0 pt-px text-sm font-[650] tabular-nums text-muted-foreground">{shortDayRow(day.date)}</span>
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className={cn('text-body break-words', !off && 'font-[650]')}>{day.option?.name ?? 'Comida libre'}</span>
        <span className="flex flex-wrap items-center gap-x-2 gap-y-1 text-label font-normal text-muted-foreground">
          {day.disabled ? (
            <span>{day.disabled === 'same' ? same : DISABLED_TEXT.free}</span>
          ) : (
            <>
              {day.past === 'skipped' && <Badge className="bg-card">No se comió</Badge>}
              {day.past === 'eaten' && <span>Ya comido ·</span>}
              {info === undefined ? (
                <span aria-hidden className="block h-[17px] w-24" />
              ) : (
                info.stock && (
                  <span className={cn(info.stock.state === 'missing' && info.stock.main && 'font-[650] text-warning-foreground dark:text-warning')}>
                    {capitalize(stockText(info.stock))}
                  </span>
                )
              )}
            </>
          )}
        </span>
      </span>
      {off ? (
        <span aria-hidden className="w-[22px] shrink-0" />
      ) : (
        <ChoiceInput type="radio" name="bring-day" checked={checked} onChange={onSelect} />
      )}
    </label>
  )
}

// La hoja «Traer la comida de otro día» (#453): se monta de nuevo en cada apertura.
export function BringSheet(props: BringSheetProps) {
  const { open, scope, people, viewerId, today, saving, error, onClose } = props
  // Mientras baja ya se ha guardado: sigue enseñando lo que había, no la comida ya cambiada.
  const [shown, setShown] = useState({ meal: props.meal, days: props.days })
  if (open && (shown.meal !== props.meal || shown.days !== props.days)) setShown({ meal: props.meal, days: props.days })
  const { meal, days } = shown
  const [picked, setPicked] = useState<string | null>(() => defaultBringDay(days))
  const [who, setWho] = useState<'all' | 'me'>('all')
  const source = days.find((day) => day.date === picked && !day.disabled)
  const askWho = scope === 'all' && people.length > 1 && viewerId !== undefined
  const userId = scope === 'mine' || (askWho && who === 'me') ? (viewerId ?? null) : null
  const notes = source
    ? bringNotes({
        target: meal,
        source,
        today,
        userId: people.length > 1 ? userId : null,
        people,
        batchDishId: props.batchDishId,
        dishes: props.dishes,
      })
    : []

  return (
    <Dialog.Root open={open} onOpenChange={(next) => !next && onClose()}>
      <Dialog.Portal>
        <Dialog.Overlay className={SHEET_OVERLAY} />
        <Dialog.Content
          onCloseAutoFocus={(event) => {
            event.preventDefault()
            props.onCloseFocus()
          }}
          className={`${SHEET_MOTION} fixed inset-x-0 bottom-0 z-50 mx-auto flex max-h-[85dvh] max-w-[560px] flex-col gap-3 rounded-t-sheet bg-card p-4 pb-[max(1.25rem,env(safe-area-inset-bottom))] shadow-flotante`}
        >
          <div className="flex items-start gap-2">
            <div className="flex min-w-0 flex-1 flex-col gap-0.5">
              <Dialog.Title className="text-title">Traer la comida de otro día</Dialog.Title>
              <Dialog.Description className="text-body text-muted-foreground">{targetText(meal.meal, meal.date, today)}</Dialog.Description>
            </div>
            <Dialog.Close asChild>
              <Button type="button" variant="ghost" size="icon" className="-mt-2 -mr-2 text-muted-foreground" aria-label="Cerrar">
                <X strokeWidth={1.9} aria-hidden />
              </Button>
            </Dialog.Close>
          </div>
          <div role="radiogroup" aria-label="Día" className="-mx-3 flex min-h-0 flex-col overflow-y-auto">
            {days.map((day) => (
              <DayRow
                key={day.date}
                day={day}
                meal={meal}
                today={today}
                info={day.option ? props.optionInfo.get(`${meal.meal}|${day.option.id}`) : undefined}
                checked={day.date === source?.date}
                onSelect={() => setPicked(day.date)}
              />
            ))}
          </div>
          <div data-save-bar className="-mx-4 flex flex-col gap-2.5 border-t px-4 pt-3.5">
            {askWho && (
              <Segmented
                label="¿Para quién?"
                showLabel
                inPanel
                value={who}
                onChange={setWho}
                options={[
                  { value: 'all', label: people.length === 2 ? 'Los dos' : 'Todos' },
                  { value: 'me', label: 'Solo yo' },
                ]}
              />
            )}
            {notes.length > 0 && (
              <div key={notes.map((note) => note.text).join()} className="flex animate-in flex-col gap-1.5 fade-in-0 duration-150">
                {notes.map((note) => {
                  const Icon = NOTE_ICON[note.kind]
                  return (
                    <p key={note.text} className="flex items-start gap-2 text-label font-normal text-muted-foreground">
                      <Icon className="mt-px size-3.5 shrink-0" strokeWidth={1.9} aria-hidden />
                      <span className="min-w-0 break-words">{note.text}</span>
                    </p>
                  )
                })}
              </div>
            )}
            {error && (
              <p role="alert" className="text-body text-destructive">
                {error}
              </p>
            )}
            <Button type="button" className="h-12" disabled={!source || saving} onClick={() => source && props.onBring(source, userId)}>
              {saving ? 'Guardando…' : source ? `Traer la del ${weekdayName(source.date)}` : 'Elige un día'}
            </Button>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
