import { useState } from 'react'
import { Segmented } from '@/components/Segmented'
import { Button } from '@/components/ui/button'
import { Card, CardTitle } from '@/components/ui/card'
import type { Food } from '@/lib/foods'
import { AddFoodToList } from './AddFoodToList'
import { AddHouseholdItem } from './AddHouseholdItem'
import type { OnCreateFood } from './useShoppingNewFood'

type Kind = 'food' | 'house'
const KINDS = [
  { value: 'food', label: 'Comida' },
  { value: 'house', label: 'De casa' },
] as const

type AddToListProps = {
  householdId: string
  foods: Food[]
  listWeek: string
  onFoodAdded: () => Promise<void>
  onHouseholdAdded: (foodId: string) => Promise<void>
  onClose: () => void
  onCreateFood: OnCreateFood
}

// El «+» de la compra: comida del catálogo (con cantidad o «a ojo») o un producto de casa de Mercadona.
export function AddToList({ householdId, foods, listWeek, onFoodAdded, onHouseholdAdded, onClose, onCreateFood }: AddToListProps) {
  const [kind, setKind] = useState<Kind>('food')
  return (
    <Card>
      <CardTitle>Añadir a la lista</CardTitle>
      <Segmented label="Qué añades" options={KINDS} value={kind} onChange={setKind} />
      {kind === 'food' ? (
        <AddFoodToList householdId={householdId} foods={foods} listWeek={listWeek} onAdded={onFoodAdded} onCreateFood={onCreateFood} />
      ) : (
        <AddHouseholdItem bare householdId={householdId} onAdded={onHouseholdAdded} onClose={onClose} />
      )}
      <Button type="button" variant="outline" onClick={onClose}>
        Hecho
      </Button>
    </Card>
  )
}
