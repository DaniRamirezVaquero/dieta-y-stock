import { offeredOptions, type ChoiceDraft } from '@/lib/dietChoices'
import { droppedChoices, type DroppedChoice, type PlannedChoice } from '@/lib/dietChoicesPlan'
import type { Diet, DietSlot } from '@/lib/diets'

export type PlanMarks = {
  // Pre-marcada con lo de «Plan» y aún sin tocar.
  isFromPlan: (slot: DietSlot) => boolean
  dropped: (slot: DietSlot) => DroppedChoice[]
}

export function planMarks(
  diet: Diet,
  draft: ChoiceDraft,
  base: ChoiceDraft,
  planSlots: Set<string> | undefined,
  planned: PlannedChoice[],
): PlanMarks {
  return {
    isFromPlan: (slot) =>
      planSlots?.has(slot.id) === true &&
      offeredOptions(slot).every((option) => (draft.options[option.id] === true) === (base.options[option.id] === true)),
    dropped: (slot) => droppedChoices(diet, draft, slot, planned),
  }
}
