// Qué migraciones del repo faltan por aplicar, por NOMBRE (producción las guarda con la fecha en que se aplicaron).
// Lo usan apply-migrations.mjs (CI) y wait-for-migrations.mjs (build de producción en Vercel).
import { readdirSync } from 'node:fs'

export const MIGRATIONS_DIR = 'supabase/migrations'
// Las migraciones con versión <= BASELINE ya estaban aplicadas (o absorbidas por otras) cuando se montó esto:
// nunca se tocan. Solo se consideran las posteriores.
export const BASELINE = '20261223120000'

export function pendingMigrations(applied, files = readdirSync(MIGRATIONS_DIR)) {
  const done = new Set(applied)
  return files
    .filter((f) => /^\d{14}_.+\.sql$/.test(f))
    .sort()
    .map((f) => ({ file: f, version: f.slice(0, 14), name: f.slice(15, -4) }))
    .filter((m) => m.version > BASELINE && !done.has(m.name))
}
