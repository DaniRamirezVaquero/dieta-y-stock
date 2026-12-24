import { Segmented } from '@/components/Segmented'
import { Card } from '@/components/ui/card'
import { formatDayInline } from '@/lib/dates'
import type { PlannedMeal } from '@/lib/planResolve'
import type { PlanPerson } from '@/lib/planWeek'
import { cn } from '@/lib/utils'
import { alsoInNextDietsText, joinNames } from './planText'
import { EVERYONE } from './recipients'

type RecipientPickerProps = {
  // Comida ligera: la opción entra además en el turno de los demás días.
  rotates: boolean
  people: PlanPerson[]
  planned: PlannedMeal
  value: string
  onChange: (value: string) => void
  // ¿Algo de la opción se ajusta a cada persona?
  adjusts: boolean
  // Se añade además a las dietas que vengan (cuando no se pregunta qué días).
  alsoNextDiets: boolean
}

function helpText({ people, planned, value, adjusts, rotates }: Omit<RecipientPickerProps, 'onChange' | 'alsoNextDiets'>): string {
  const day = formatDayInline(planned.date)
  if (value === EVERYONE) {
    const names = joinNames(people.map((person) => person.name))
    return `${names} la tendrán elegida el ${day}${adjusts ? ', cada cual con sus gramos' : ''}.`
  }
  const chosen = people.find((person) => person.userId === value)!
  const others = people.filter((person) => person.userId !== value)
  const keeps = others.map((person) => {
    const option = planned.personOptions[person.userId] ?? planned.option
    return `${person.name} sigue con «${option?.name ?? ''}»`
  })
  const also = others.length === 1 ? 'pero también podrá elegirla' : 'pero también podrán elegirla'
  const later = rotates ? ' Otros días puede entrar en el turno de cualquiera.' : ''
  return `${chosen.name} la tendrá elegida el ${day}. ${joinNames(keeps)}, ${also}.${later}`
}

export function RecipientPicker(props: RecipientPickerProps) {
  const { people, value, onChange, alsoNextDiets } = props
  const options = [
    ...people.map((person) => ({
      value: person.userId,
      label: person.name,
      leading: (
        <span
          aria-hidden
          className={cn('size-2.5 shrink-0 rounded-full', person.person === 1 ? 'bg-person-1' : 'bg-person-2')}
        />
      ),
    })),
    { value: EVERYONE, label: people.length === 2 ? 'Los dos' : 'Todos' },
  ]
  return (
    <Card>
      <Segmented
        label="¿Para quién queda elegida?"
        showLabel
        inPanel
        twoColumns={options.length > 3}
        options={options}
        value={value}
        onChange={onChange}
      />
      <p className="text-label font-normal text-muted-foreground">
        {helpText(props)}
        {alsoNextDiets && ` ${alsoInNextDietsText}`}
      </p>
    </Card>
  )
}
