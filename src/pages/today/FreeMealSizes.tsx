import { Check } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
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
import { isConfirmable } from '@/lib/pendingMeals'
import { cn } from '@/lib/utils'
import { EatOutEstimate } from './EatOutEstimate'
import { MacroParts } from './MacroParts'
import { PanelShell } from './PanelShell'
import { personMealState, type PersonMealState } from './personState'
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
  // La tarjeta está terminada (teñida).
  tinted?: boolean
  // Todos la han marcado: ya no hace falta decir que sin marcar cuenta como normal.
  confirmed?: boolean
}

const kcalText = (kcal: number | undefined) => (kcal === undefined ? 'Sin objetivo' : `≈ ${formatDecimal(kcal, 0)} kcal`)

type PersonProps = {
  item: DayPerson
  mark: FreeMark
  entry: MenuEntry
  menu: MenuEntry[]
  mine: boolean
  state: PersonMealState
  tinted: boolean
  date: string
  householdId: string
  value: AwaySize
  saving: boolean
  choose: (userId: string, change: FreeSizeChange, size: AwaySize | null) => Promise<boolean>
}

// Lo de una persona: qué comió (texto y cifras, a mano o con Gemini) o, a ojo, ligera/normal/copiosa.
function FreePerson({ item, mark, entry, menu, mine, state, tinted, date, householdId, value, saving, choose }: PersonProps) {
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
    <PanelShell
      name={displayName}
      person={item.person}
      state={state}
      mine={mine}
      tinted={tinted}
      busy={saving}
      kcal={<span className="whitespace-nowrap">{kcalText(kcal)}</span>}
    >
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
    </PanelShell>
  )
}

// Sin formulario (aún no toca, ya no se puede o quedó como otra cosa): lo registrado, si lo hay.
function StaticPerson({ item, state, mine, tinted, away }: { item: DayPerson; state: PersonMealState; mine: boolean; tinted: boolean; away: boolean }) {
  return (
    <PanelShell name={item.member.displayName} person={item.person} state={state} mine={mine} tinted={tinted}>
      {state.macros && (
        <p className="text-label font-normal tabular-nums text-muted-foreground">
          <MacroParts macros={state.macros} />
        </p>
      )}
      {state.note && <p className="text-label font-normal break-words text-muted-foreground">{state.note}</p>}
      {away && <p className="text-body text-muted-foreground">No sale del stock</p>}
      {state.kind === 'skipped' && <p className="text-body text-muted-foreground">No sale del stock</p>}
      {state.kind === 'unrecorded' && <p className="text-body text-muted-foreground">No cuenta en el día</p>}
    </PanelShell>
  )
}

// «¿Cómo fue?» de una comida libre, dentro del panel de cada persona: qué comió o, a ojo, ligera, normal o copiosa.
// Sin marcar cuenta como normal.
export function FreeMealSizes({ entry, menu, people, mine, confirmation, date, now, times, householdId, onChanged, tinted = false, confirmed = false }: Props) {
  const { choose, settle, pending, saving, error } = useFreeMealSize(householdId, date, entry.meal, onChanged)
  // Al llegar el día recargado, lo guardado manda sobre lo recién elegido.
  useEffect(settle, [settle, confirmation])

  const confirmable = isConfirmable(date, entry.meal, now, times)
  const panels = people.map((item) => {
    const mark = freeMarkOf(confirmation, item.member.userId)
    const log = confirmation?.logs.find((candidate) => candidate.userId === item.member.userId)
    const state = personMealState({ person: item, entry, menu, log, first: mine })
    // Quien tiene otro registro (dejó de ser libre tras confirmarla) solo lo enseña.
    return { item, mark, state, form: confirmable && mark.kind !== 'other' }
  })
  const forms = panels.some((panel) => panel.form)

  return (
    <div className="flex flex-col gap-2">
      <div className={cn('grid gap-2', forms || people.length === 1 ? 'grid-cols-1' : 'grid-cols-2')}>
        {panels.map(({ item, mark, state, form }) =>
          form ? (
            <FreePerson
              key={item.member.userId}
              item={item}
              mark={mark}
              entry={entry}
              menu={menu}
              mine={mine}
              state={state}
              tinted={tinted}
              date={date}
              householdId={householdId}
              value={pending[item.member.userId] ?? shownSize(mark) ?? 'normal'}
              saving={saving !== null}
              choose={choose}
            />
          ) : (
            <StaticPerson key={item.member.userId} item={item} state={state} mine={mine} tinted={tinted} away={state.kind === 'away'} />
          ),
        )}
      </div>
      {forms && !confirmed && <p className="text-label font-normal text-muted-foreground">Sin marcar cuenta como normal.</p>}
      {error && (
        <p role="alert" className="text-body text-destructive">
          {error}
        </p>
      )}
    </div>
  )
}
