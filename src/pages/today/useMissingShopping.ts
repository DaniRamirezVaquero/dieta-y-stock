import { useEffect, useState } from 'react'
import { watchWrites } from '@/lib/dataCache'
import { recall, remember } from '@/lib/screenMemory'
import { onNeedsSynced } from '@/lib/scheduleSignal'
import { fetchMissingShopping, NO_MISSING, type MissingShopping } from '@/lib/missingShopping'

type Loaded = { key: string; missing: MissingShopping }

// Lo que falta comprar para hoy y mañana. `reloadKey` fuerza otra carga (al confirmar una comida cambia el stock);
// al volver de «Compra» la pantalla se monta de nuevo y se recuenta, así que lo comprado deja de avisar. También se
// recuenta al acabar de subirse lo que lleva cada comida (lo de quien ya ha comido deja de pedirse). Si falla,
// se queda sin aviso: la lista de «Hoy» sigue con lo demás.
export function useMissingShopping(
  householdId: string | null,
  today: string,
  userId: string | null,
  reloadKey: number | string,
): { missing: MissingShopping; loaded: boolean } {
  const [loaded, setLoaded] = useState<Loaded | null>(() => recall(`missing|${householdId}|${today}|${userId}`))
  const [synced, setSynced] = useState(0)
  useEffect(() => onNeedsSynced(() => setSynced((count) => count + 1)), [])
  const key = `${householdId}|${today}|${userId}|${reloadKey}|${synced}`

  useEffect(() => {
    if (!householdId) return
    let ignore = false
    const { isCurrent } = watchWrites()
    fetchMissingShopping(householdId, today, userId)
      .then((result) => {
        if (ignore) return
        const next = { key, missing: result.data ?? NO_MISSING }
        if (result.data) remember(`missing|${householdId}|${today}|${userId}`, next, isCurrent)
        setLoaded(next)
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
