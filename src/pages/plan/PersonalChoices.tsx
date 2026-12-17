import { Users } from 'lucide-react'
import { useCallback, useRef, useState, type ReactNode, type Ref } from 'react'
import { ChoiceInput } from '@/components/ChoiceInput'
import { PersonDot } from '@/components/PersonDot'
import { Button } from '@/components/ui/button'
import type { DietOption } from '@/lib/diets'
import type { PlannedMeal } from '@/lib/planResolve'
import type { PlanPerson } from '@/lib/planWeek'
import { OptionName } from './OptionName'
import { OptionInfoLine } from './OptionInfoLine'
import type { OptionInfo } from '@/lib/planOptionInfo'
import { SECONDARY_ACTION } from './secondaryAction'

export type PersonalChoicesProps = {
  meal: PlannedMeal
  people: PlanPerson[]
  busy: boolean
  onChoosePerson: (meal: PlannedMeal, userId: string, option: DietOption | null) => void
  onSameForAll: (meal: PlannedMeal) => Promise<boolean | undefined> | undefined
  // Devuelve a cada persona la opción propia que tenía (para «Deshacer»); true si se guardó.
  onRestore: (meal: PlannedMeal, byUser: Array<{ userId: string; optionId: string }>) => Promise<boolean | undefined> | undefined
  // Cantidades y stock por opción: en cada lista, los de su persona.
  optionInfo?: Map<string, OptionInfo>
  // La elección de la casa y lo que va justo debajo de ella (la acción principal).
  house: ReactNode
  children?: ReactNode
  // Comparte la fila de acciones secundarias con «Distinta para cada uno».
  addOption: ReactNode
}

type PersonChoiceProps = Pick<PersonalChoicesProps, 'meal' | 'busy' | 'onChoosePerson' | 'optionInfo'> & {
  person: PlanPerson
  ref?: Ref<HTMLDivElement>
}

// Lo que come una persona; elegir la de la casa le quita la opción propia.
function PersonChoice({ meal, person, busy, onChoosePerson, optionInfo, ref }: PersonChoiceProps) {
  const chosen = meal.personOptions[person.userId] ?? meal.option
  return (
    <div ref={ref} className="rounded-inner bg-secondary px-3 py-1">
      <fieldset className="flex flex-col">
        <legend className="float-left flex w-full items-baseline gap-2 pt-2">
          <span className="sr-only">Opción de </span>
          <PersonDot name={person.name} person={person.person} />
          {meal.awayUserIds.includes(person.userId) && (
            <span className="text-label font-normal text-muted-foreground">fuera</span>
          )}
        </legend>
        <div className="clear-left flex flex-col">
          {meal.slot.options.map((option) => (
            <label key={option.id} className="flex min-h-11 items-start gap-3 py-2">
              <ChoiceInput
                type="radio"
                name={`${meal.date}-${meal.meal}-${person.userId}`}
                checked={option.id === chosen?.id}
                onChange={() => !busy && onChoosePerson(meal, person.userId, option.id === meal.option?.id ? null : option)}
                className="mt-0.5"
              />
              <span className="min-w-0">
                <OptionName option={option} />
                <OptionInfoLine info={optionInfo?.get(`${meal.meal}|${option.id}`)} userId={person.userId} />
              </span>
            </label>
          ))}
        </div>
      </fieldset>
    </div>
  )
}

// «Distinta para cada uno»: bajo la elección de la casa, una por persona. Solo si hay algo que elegir y más de una
// persona; queda abierto mientras alguien coma otra cosa.
export function PersonalChoices(props: PersonalChoicesProps) {
  const { meal, people, busy, house, children, addOption } = props
  const [asked, setAsked] = useState(false)
  // Lo que comía cada uno antes de «Igual para todos», para deshacerlo.
  const [undo, setUndo] = useState<{ houseId: string | undefined; byUser: Array<{ userId: string; optionId: string }> } | null>(null)
  // El botón pulsado desaparece al abrir y al cerrar: al abrir, el foco pasa a lo que come la primera persona; al
  // cerrar, vuelve al botón que abre.
  const focusNext = useRef(false)
  const openButton = useCallback((node: HTMLButtonElement | null) => {
    if (!node || !focusNext.current) return
    focusNext.current = false
    node.focus()
  }, [])
  const firstChoice = useCallback((node: HTMLDivElement | null) => {
    if (!node || !focusNext.current) return
    focusNext.current = false
    node.querySelector<HTMLInputElement>('input:checked')?.focus()
  }, [])

  const canSplit = meal.slot.options.length > 1 && people.length > 1
  const open = canSplit && (asked || Object.keys(meal.personOptions).length > 0)
  const sameText = people.length === 2 ? 'Igual para los dos' : 'Igual para todos'

  return (
    <>
      {open && <p className="text-label text-muted-foreground">Para la casa</p>}
      {house}
      {children}
      {undo && undo.houseId === meal.option?.id && !open && (
        <p role="status" className="flex flex-wrap items-center gap-x-2 text-body">
          {sameText}.
          <Button
            type="button"
            variant="ghost"
            className="-ml-1 h-11 px-1 text-primary hover:text-primary"
            onClick={async () => {
              if (busy) return
              const saved = await props.onRestore(meal, undo.byUser)
              if (saved) {
                setAsked(true)
                setUndo(null)
              }
            }}
          >
            Deshacer
          </Button>
        </p>
      )}
      {open &&
        people.map((person, index) => (
          <PersonChoice
            key={person.userId}
            ref={index === 0 ? firstChoice : undefined}
            meal={meal}
            person={person}
            busy={busy}
            optionInfo={props.optionInfo}
            onChoosePerson={(...choice) => {
              // Sigue abierto aunque esta elección deje a todos con la de la casa.
              setAsked(true)
              setUndo(null)
              props.onChoosePerson(...choice)
            }}
          />
        ))}
      <div className="-mt-2 flex flex-wrap gap-x-1">
        {canSplit && !open && (
          <Button
            key="split"
            ref={openButton}
            type="button"
            variant="ghost"
            className={SECONDARY_ACTION}
            onClick={() => {
              focusNext.current = true
              setAsked(true)
            }}
          >
            <Users strokeWidth={1.9} aria-hidden />
            Distinta para cada uno
          </Button>
        )}
        {open && (
          <Button
            key="same"
            type="button"
            variant="ghost"
            className={SECONDARY_ACTION}
            onClick={async () => {
              if (busy) return
              const before = Object.entries(meal.personOptions).map(([userId, option]) => ({ userId, optionId: option.id }))
              focusNext.current = true
              setAsked(false)
              const saved = await props.onSameForAll(meal)
              if (saved && before.length > 0) setUndo({ houseId: meal.option?.id, byUser: before })
            }}
          >
            <Users strokeWidth={1.9} aria-hidden />
            {sameText}
          </Button>
        )}
        {addOption}
      </div>
    </>
  )
}
