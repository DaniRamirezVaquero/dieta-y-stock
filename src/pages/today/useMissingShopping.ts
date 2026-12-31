import { useCallback, useEffect, useState } from 'react'
import { watchWrites } from '@/lib/dataCache'
import { recall, remember } from '@/lib/screenMemory'
import { onNeedsSynced } from '@/lib/scheduleSignal'
import { fetchMissingShopping, NO_MISSING, type MissingShopping } from '@/lib/missingShopping'

type Loaded = { key: string; missing: MissingShopping; failed?: boolean }

// Lo que falta comprar para hoy y mañana. `reloadKey` fuerza otra carga (al confirmar una comida cambia el stock);
// al volver de «Compra» la pantalla se monta de nuevo y se recuenta, así que lo comprado deja de avisar. También se
// recuenta al acabar de subirse lo que lleva cada comida (lo de quien ya ha comido deja de pedirse). Si falla,
// se queda sin aviso (la lista de «Hoy» sigue con lo demás) y `failed` lo dice, con `retry` para volver a mirar.
export function useMissingShopping(
  householdId: string | null,
  today: string,
  userId: string | null,
  reloadKey: number | string,
): { missing: MissingShopping; loaded: boolean; failed: boolean; retry: () => void } {
  const [loaded, setLoaded] = useState<Loaded | null>(() => recall(`missing|${householdId}|${today}|${userId}`))
  const [synced, setSynced] = useState(0)
  useEffect(() => onNeedsSynced(() => setSynced((count) => count + 1)), [])
  const [attempt, setAttempt] = useState(0)
  const retry = useCallback(() => setAttempt((count) => count + 1), [])
  const key = `${householdId}|${today}|${userId}|${reloadKey}|${synced}|${attempt}`

  useEffect(() => {
    if (!householdId) return
    let ignore = false
    const { isCurrent } = watchWrites()
    fetchMissingShopping(householdId, today, userId)
      .then((result) => {
        if (ignore) return
        const next = { key, missing: result.data ?? NO_MISSING, failed: !result.data }
        if (result.data) remember(`missing|${householdId}|${today}|${userId}`, next, isCurrent)
        setLoaded(next)
      })
      .catch(() => {
        if (!ignore) setLoaded({ key, missing: NO_MISSING, failed: true })
      })
    return () => {
      ignore = true
    }
  }, [householdId, today, userId, key])

  // Al recargar se enseña lo anterior hasta que llegue lo nuevo.
  const current = loaded !== null && loaded.key === key
  return { missing: loaded?.missing ?? NO_MISSING, loaded: current, failed: current && loaded.failed === true, retry }
}
