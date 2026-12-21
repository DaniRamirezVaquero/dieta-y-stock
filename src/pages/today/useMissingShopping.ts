import { useEffect, useState } from 'react'
import { fetchMissingShopping, NO_MISSING, type MissingShopping } from '@/lib/missingShopping'

type Loaded = { key: string; missing: MissingShopping }

// Lo que falta comprar para hoy y mañana. `reloadKey` fuerza otra carga (al confirmar una comida cambia el stock);
// al volver de «Compra» la pantalla se monta de nuevo y se recuenta, así que lo comprado deja de avisar. Si falla,
// se queda sin aviso: la fila de «Hoy» sigue con lo demás.
export function useMissingShopping(
  householdId: string | null,
  today: string,
  userId: string | null,
  reloadKey: number,
): { missing: MissingShopping; loaded: boolean } {
  const [loaded, setLoaded] = useState<Loaded | null>(null)
  const key = `${householdId}|${today}|${userId}|${reloadKey}`

  useEffect(() => {
    if (!householdId) return
    let ignore = false
    fetchMissingShopping(householdId, today, userId)
      .then((result) => {
        if (!ignore) setLoaded({ key, missing: result.data ?? NO_MISSING })
      })
      .catch(() => {
        if (!ignore) setLoaded({ key, missing: NO_MISSING })
      })
    return () => {
      ignore = true
    }
  }, [householdId, today, userId, key])

  // Al recargar se enseña lo anterior hasta que llegue lo nuevo.
  return { missing: loaded?.missing ?? NO_MISSING, loaded: loaded !== null && loaded.key === key }
}
