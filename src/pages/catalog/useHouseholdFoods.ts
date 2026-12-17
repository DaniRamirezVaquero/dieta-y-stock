import { useContext, useEffect, useState } from 'react'
import { AuthContext } from '@/auth/authContext'
import { fetchFoods } from '@/lib/foods'

export type NamedFood = { id: string; name: string }

// Alimentos de la casa (solo id y nombre) para avisar de duplicados. Si la carga falla, la lista queda vacía y el aviso no sale.
// Usa el contexto directo (no `useAuth`): las fichas que lo montan también se prueban sin proveedor de sesión.
export function useHouseholdFoods(): NamedFood[] {
  const auth = useContext(AuthContext)
  const householdId = auth?.status === 'signedIn' ? auth.membership?.householdId : undefined
  const [foods, setFoods] = useState<NamedFood[]>([])

  useEffect(() => {
    if (!householdId) return
    let ignore = false
    fetchFoods(householdId)
      .then(({ data }) => {
        if (!ignore) setFoods(data ? data.map(({ id, name }) => ({ id, name })) : [])
      })
      .catch(() => {
        if (!ignore) setFoods([])
      })
    return () => {
      ignore = true
    }
  }, [householdId])

  return foods
}
