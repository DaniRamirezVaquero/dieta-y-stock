import { todayISO } from '@/lib/dates'
import { CookingPot } from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import { LinkRow } from '@/components/LinkRow'
import { Card, CardTitle } from '@/components/ui/card'
import { proposeBatches, type BatchProposal } from '@/lib/planBatches'
import { loadPlanWeek } from '@/lib/planWeek'
import { planPath } from '@/routes/paths'

type Hints = { proposals: BatchProposal[]; failed: boolean }

// Las tandas que salen con lo que se acaba de elegir; cada una abre su revisión en «Plan».
export function BatchHints({ householdId, monday }: { householdId: string; monday: string }) {
  const [hints, setHints] = useState<Hints | null>(null)

  useEffect(() => {
    let ignore = false
    loadPlanWeek(householdId, monday).then(({ data, error }) => {
      if (ignore) return
      if (error) setHints({ proposals: [], failed: true })
      else setHints({ proposals: proposeBatches(data.days, data.dishes, data.people.length, todayISO()), failed: false })
    })
    return () => {
      ignore = true
    }
  }, [householdId, monday])

  // Llegan después del aviso de guardado: se traen a la vista con los botones que las siguen.
  const reveal = useCallback((node: HTMLDivElement | null) => node?.scrollIntoView?.({ block: 'start' }), [])

  const proposals = hints?.proposals ?? []
  return (
    <>
      {/* Siempre montada: una región que nace ya con texto no se anuncia. */}
      <p role="status" className="text-body text-muted-foreground empty:hidden">
        {hints?.failed ? 'No hemos podido mirar las tandas. Las tienes en «Plan».' : null}
      </p>
      {proposals.length > 0 && (
        <Card ref={reveal} className="gap-1">
          <CardTitle>Tandas que puedes hacer</CardTitle>
          <ul>
            {proposals.map(({ dish, meals }) => (
              <li key={dish.id}>
                <LinkRow icon={CookingPot} label={`${dish.name} · ${meals.length} comidas`} to={planPath(monday, dish.id)} />
              </li>
            ))}
          </ul>
        </Card>
      )}
    </>
  )
}
