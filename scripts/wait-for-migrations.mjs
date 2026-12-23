// El build de producción de Vercel espera a que las migraciones estén aplicadas antes de publicar el cliente: Vercel
// construye al fusionar y el CI las aplica unos 15 minutos después. Si no llegan, el build falla y sigue sirviéndose el
// despliegue anterior. En previews y en local no hace nada.
import { pathToFileURL } from 'node:url'
import { pendingMigrations } from './pending-migrations.mjs'

const POLL_MS = 20_000
// Vercel corta los builds a los 45 minutos.
const TIMEOUT_MS = 40 * 60_000

export async function fetchApplied(url, key, fetcher = fetch) {
  const res = await fetcher(`${url}/rest/v1/rpc/applied_migrations`, {
    method: 'POST',
    headers: { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
    body: '{}',
  })
  if (!res.ok) throw new Error(`HTTP ${res.status}`)
  return res.json()
}

export async function waitForMigrations({ applied, pending = pendingMigrations, sleep, now = Date.now, log = console.log }) {
  const deadline = now() + TIMEOUT_MS
  for (;;) {
    let waiting
    try {
      const missing = pending(await applied())
      if (missing.length === 0) return true
      waiting = missing.map((m) => m.name).join(', ')
    } catch (error) {
      // También la primera vez, antes de que exista la función: se reintenta.
      waiting = `no se pueden consultar (${error.message})`
    }
    if (now() >= deadline) {
      log(`Las migraciones siguen sin aplicar: ${waiting}. No se publica.`)
      return false
    }
    log(`Esperando migraciones: ${waiting}`)
    await sleep(POLL_MS)
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href && process.env.VERCEL_ENV === 'production') {
  const { VITE_SUPABASE_URL: url, VITE_SUPABASE_ANON_KEY: key } = process.env
  const ready = await waitForMigrations({
    applied: () => fetchApplied(url, key),
    sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
  })
  if (!ready) process.exit(1)
}
