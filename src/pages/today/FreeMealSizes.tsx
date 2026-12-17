import { Check } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { PersonDot } from '@/components/PersonDot'
import { Button } from '@/components/ui/button'
import { formatDecimal } from '@/lib/decimal'
import type { MenuEntry } from '@/lib/dayMenu'
import { MEAL_LABEL } from '@/lib/dietLabels'
import {
  freeEstimateChange,
  freeMarkOf,
  freeMealMacros,
  freeSizeChange,
  hasEstimate,
  shownSize,
  type FreeMark,
  type FreeSizeChange,
} from '@/lib/freeMeal'
import { clearEstimate, draftFromLog, draftMacros, EMPTY_DRAFT, logEstimate, type EstimateDraft } from '@/lib/mealEstimateDraft'
import { clearDraft, draftKey, loadDraft, saveDraft } from '@/lib/mealEstimateStore'
import { plannedMealMacros } from '@/lib/mealIntake'
import type { AwaySize, MealConfirmation } from '@/lib/mealLogs'
import type { MealTimes } from '@/lib/mealSchedule'
import { confirmStarted, isConfirmable } from '@/lib/pendingMeals'
import { ConfirmedLines } from './ConfirmedMeal'
import { EatOutEstimate } from './EatOutEstimate'
import type { DayPerson } from './useDayPortions'
import { useFreeMealSize } from './useFreeMealSize'

type Props = {
  // La comida libre.
  entry: MenuEntry
  // Menú de la casa del día: de ahí sale la parte del objetivo de cada persona.
  menu: MenuEntry[]
  // Quienes se ven.
  people: DayPerson[]
  // «Mi día»: habla en segunda persona.
  mine: boolean
  confirmation: MealConfirmation | undefined
  date: string
  now: Date
  // Horario de quien mira (pendingMeals.ts).
  times: MealTimes
  householdId: string
  onChanged: () => void
  // La tarjeta ya enseña el resumen de lo confirmado (filas con sello): aquí no se repite.
  summaryShown?: boolean
}

const kcalText = (kcal: number | undefined) => (kcal === undefined ? 'Sin objetivo' : `≈ ${formatDecimal(kcal, 0)} kcal`)

type PersonProps = {
  item: DayPerson
  mark: FreeMark
  entry: MenuEntry
  menu: MenuEntry[]
  mine: boolean
  several: boolean
  date: string
  householdId: string
  value: AwaySize
  saving: boolean
  choose: (userId: string, change: FreeSizeChange, size: AwaySize | null) => Promise<boolean>
}

// Lo de una persona: qué comió (texto y cifras, a mano o con Gemini) o, a ojo, ligera/normal/copiosa.
function FreePerson({ item, mark, entry, menu, mine, several, date, householdId, value, saving, choose }: PersonProps) {
  const { userId, displayName } = item.member
  const key = draftKey(userId, date, entry.meal)
  const saved = mark.kind === 'marked' && mark.log ? draftFromLog(mark.log) : EMPTY_DRAFT
  const [draft, setDraft] = useState<EstimateDraft>(() => loadDraft(key) ?? saved)
  // Si lo guardado cambia desde fuera (otro móvil, o este mismo tras guardar), el borrador vuelve a lo guardado.
  const savedSignature = JSON.stringify(saved)
  const first = useRef(true)
  useEffect(() => {
    if (first.current) return void (first.current = false)
    setDraft(JSON.parse(savedSignature) as EstimateDraft)
  }, [savedSignature])
  // Lo escrito sin guardar se conserva por si Android cierra la app al ir a la de Gemini.
  useEffect(() => {
    if (JSON.stringify(draft) === savedSignature) clearDraft(key)
    else saveDraft(key, draft)
  }, [draft, savedSignature, key])

  const planned = plannedMealMacros(item, entry.meal, menu)
  const written = draftMacros(draft, planned)
  const sizeMacros = (size: AwaySize) => freeMealMacros(item, entry.meal, menu, size)
  const kcal = written?.kcal ?? sizeMacros(value)?.kcal
  const meal = MEAL_LABEL[entry.meal].toLowerCase()
  const label = mine ? `Cómo fue tu ${meal} libre` : `Cómo fue la ${meal} libre de ${displayName}`
  const stored = mark.kind === 'marked' && hasEstimate(mark) ? mark.log : undefined
  const unchanged =
    written !== null &&
    stored?.macros !== undefined &&
    stored.macros !== null &&
    stored.macros.kcal === written.kcal &&
    stored.macros.protein === written.protein &&
    stored.macros.carbs === written.carbs &&
    stored.macros.fat === written.fat &&
    (stored.estimate?.text ?? '') === draft.text.trim() &&
    stored.estimate?.source === draft.source

  const save = async () => {
    const estimate = logEstimate(draft, true)
    if (written && estimate && (await choose(userId, freeEstimateChange(mark, userId, written, estimate), null))) clearDraft(key)
  }
  const text = draft.text.trim()

  return (
    <div className="flex min-w-0 flex-col gap-2.5 rounded-inner bg-secondary p-2.5" aria-busy={saving}>
      <div className="flex flex-wrap items-baseline justify-between gap-x-2">
        {several ? <PersonDot name={displayName} person={item.person} /> : <span className="text-body font-[650]">¿Cómo fue?</span>}
        <span className="text-label font-normal whitespace-nowrap tabular-nums text-muted-foreground">{kcalText(kcal)}</span>
      </div>
      <EatOutEstimate
        householdId={householdId}
        meal={entry.meal}
        name={displayName}
        asking={null}
        draft={draft}
        onChange={setDraft}
        size={value}
        sizeLabel={label}
        hasMacros={written !== null}
        onSize={(size) => {
          setDraft(clearEstimate(draft))
          void choose(userId, freeSizeChange(mark, size, userId, sizeMacros(size), text === '' ? undefined : text), size)
        }}
        actions={
          written !== null && !unchanged ? (
            <Button type="button" disabled={saving} onClick={() => void save()} className="rounded-control">
              <Check className="size-[17px]" aria-hidden />
              Confirmar
            </Button>
          ) : undefined
        }
      />
    </div>
  )
}

// «¿Cómo fue?» de una comida libre: qué comió cada persona o, a ojo, ligera, normal o copiosa. Sin marcar cuenta como normal.
export function FreeMealSizes({ entry, menu, people, mine, confirmation, date, now, times, householdId, onChanged, summaryShown = false }: Props) {
  const { choose, settle, pending, saving, error } = useFreeMealSize(householdId, date, entry.meal, onChanged)
  // Al llegar el día recargado, lo guardado manda sobre lo recién elegido.
  useEffect(settle, [settle, confirmation])

  const marks = people.map((item) => ({ item, mark: freeMarkOf(confirmation, item.member.userId) }))
  // Quien tiene otro registro (la comida dejó de ser libre tras confirmarla) lo enseña la tarjeta con su «Deshacer».
  const own = marks.filter(({ mark }) => mark.kind !== 'other')
  if (own.length === 0) return null

  if (!isConfirmable(date, entry.meal, now, times)) {
    if (!confirmStarted(date, entry.meal, now, times)) return null
    if (summaryShown) return null
    const logs = (confirmation?.logs ?? []).filter((log) => log.status === 'free' && own.some(({ item }) => item.member.userId === log.userId))
    return logs.length === 0 ? null : <ConfirmedLines people={people} logs={logs} />
  }

  return (
    <div className="flex flex-col gap-2">
      {own.map(({ item, mark }) => (
        <FreePerson
          key={item.member.userId}
          item={item}
          mark={mark}
          entry={entry}
          menu={menu}
          mine={mine}
          several={own.length > 1}
          date={date}
          householdId={householdId}
          value={pending[item.member.userId] ?? shownSize(mark) ?? 'normal'}
          saving={saving !== null}
          choose={choose}
        />
      ))}
      {!summaryShown && <p className="text-label font-normal text-muted-foreground">Sin marcar cuenta como normal.</p>}
      {error && (
        <p role="alert" className="text-body text-destructive">
          {error}
        </p>
      )}
    </div>
  )
}
