import { useContext, useEffect, useState } from 'react'
import { AuthContext } from '@/auth/authContext'
import { FoodSearchSelect } from '@/components/FoodSearchSelect'
import { Button } from '@/components/ui/button'
import { Card, CardTitle } from '@/components/ui/card'
import { equivalentsOf, suggestEquivalent } from '@/lib/foodEquivalence'
import { fetchFoods, type Food } from '@/lib/foods'
import type { GroupChange } from '@/lib/foodSwaps'

const NONE_OPTION = [{ value: '', label: 'Ninguno', pinned: true }]

// Mejora 87: de qué otros alimentos es la misma base. La app solo sugiere; lo decide quien guarda.
export function FoodEquivalents({ foodId, name, change, onChange }: { foodId?: string; name: string; change: GroupChange; onChange: (change: GroupChange) => void }) {
  const auth = useContext(AuthContext)
  const householdId = auth?.status === 'signedIn' ? auth.membership?.householdId : undefined
  const [foods, setFoods] = useState<Food[]>([])

  useEffect(() => {
    if (!householdId) return
    let ignore = false
    fetchFoods(householdId)
      .then(({ data }) => {
        if (!ignore) setFoods(data ?? [])
      })
      // Sin la lista no hay nada que proponer.
      .catch(() => undefined)
    return () => {
      ignore = true
    }
  }, [householdId])

  const self = foods.find((food) => food.id === foodId)
  const group = self ? equivalentsOf(self, foods) : []
  const others = foods.filter((food) => food.id !== foodId && !group.includes(food))
  if (group.length === 0 && others.length === 0) return null
  const suggested = group.length === 0 ? suggestEquivalent(name, others, foodId) : null
  const leaving = change !== null && 'leave' in change

  return (
    <Card>
      <CardTitle>Lo mismo en otra forma</CardTitle>
      {group.length > 0 && (
        <div className="flex items-center justify-between gap-2">
          <p className="min-w-0 break-words text-body">
            {leaving ? 'Al guardar dejará de ser equivalente.' : group.map((food) => food.name).join(', ')}
          </p>
          <Button type="button" variant="ghost" className="shrink-0 text-primary" onClick={() => onChange(leaving ? null : { leave: true })}>
            {leaving ? 'Deshacer' : 'Quitar'}
          </Button>
        </div>
      )}
      {!leaving && others.length > 0 && (
        <FoodSearchSelect
          label={group.length > 0 ? 'Añadir otro' : 'Alimento equivalente'}
          hint={
            suggested
              ? `Parece lo mismo que ${suggested.name}. Elígelo si lo es.`
              : 'Si tienes uno en casa, la app te propondrá usarlo en lugar del otro.'
          }
          placeholder="Ninguno"
          emptyText="Escribe para buscar entre tus alimentos."
          foods={others}
          // Solo alimentos de casa que ya existen: ni Mercadona ni crear (sin `onCreate`).
          mercadona={false}
          searchOnly
          extraOptions={NONE_OPTION}
          value={change !== null && 'join' in change ? change.join : ''}
          onChange={(value) => onChange(value === '' ? null : { join: value })}
        />
      )}
    </Card>
  )
}
