import type { StorageLocation } from '@/lib/catalogLabels'
import type { Catalog } from '@/lib/dayPortions'
import { cookedBatch, rationLines } from '@/lib/mealBatch'
import { withoutByEye, type Proposal, type ProposalLine } from '@/lib/mealConsumption'
import type { ConsumptionLine, CookedLeftovers } from '@/lib/mealLogs'
import { mergeConsumption } from '@/lib/mealOther'

// Lo que manda la pantalla de confirmar: las salidas con su dueño, la tanda y quién ha comido de la olla.

export type EditedLine = { line: ProposalLine; value: number | null }

const planConsumption = (entries: EditedLine[]): ConsumptionLine[] =>
  entries.flatMap(({ line, value }): ConsumptionLine[] => {
    if (value === null || value <= 0) return []
    const target = 'foodId' in line.target ? { foodId: line.target.foodId } : { dishId: line.target.dishId }
    return [{ ...target, quantity: value, userId: line.owner }]
  })

type Input = {
  proposal: Proposal
  // Las líneas del plan con lo que hay escrito (vacío si nadie come lo del plan).
  plan: EditedLine[]
  // Lo de quienes comen «otra cosa», ya con su dueño.
  others: ConsumptionLine[]
  catalog: Catalog
  // Dónde se guarda la tanda.
  place: StorageLocation
  // Alguien ya comió de la olla antes de esta confirmación.
  started: boolean
}

export type Consumption = {
  lines: ConsumptionLine[]
  cooked: CookedLeftovers | null
  // Quienes quedan apuntados como que han comido de la olla.
  fromPot: ReadonlySet<string>
}

export function confirmationConsumption({ proposal, plan, others, catalog, place, started }: Input): Consumption {
  const fromPlan = planConsumption(plan)
  // Sin nadie que coma lo del plan no hay tanda en la propuesta; con todo «a ojo» la hay aunque no salga ninguna línea.
  const cooked = cookedBatch(proposal.batch, fromPlan, catalog, place)
  const rations = cooked && proposal.batch ? rationLines(proposal.batch) : []
  // Sin «otra cosa» salen tal cual las líneas del plan (sin redondear lo escrito).
  const eaten = others.length > 0 ? mergeConsumption(fromPlan, others) : fromPlan
  const lines = withoutByEye([...eaten, ...rations], catalog)
  const potOut = cooked !== null || fromPlan.some((line) => !line.userId)
  return { lines, cooked, fromPot: new Set(started || potOut ? proposal.sharers : []) }
}
