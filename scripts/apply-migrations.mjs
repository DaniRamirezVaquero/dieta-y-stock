// Aplica en producción las migraciones de supabase/migrations que aún no están, por NOMBRE (no por versión):
// producción las guarda con la fecha en que se aplicaron, así que `supabase db push` no sirve (ver CLAUDE.md).
// Usa la Management API de Supabase con SUPABASE_ACCESS_TOKEN (necesita permiso de escritura en la base de datos).
// Cada migración y su registro en supabase_migrations.schema_migrations van en una sola petición (una transacción).
//
// Uso: node scripts/apply-migrations.mjs [--dry-run]
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

const PROJECT_REF = process.env.PROJECT_REF ?? 'uweuyuntaatindibplzs'
const TOKEN = process.env.SUPABASE_ACCESS_TOKEN
const DIR = 'supabase/migrations'
// Las migraciones con versión <= BASELINE ya estaban aplicadas (o absorbidas por otras) cuando se montó esto:
// nunca se tocan. Solo se consideran las posteriores.
const BASELINE = '20261223120000'
const MAX_PENDING = 5 // más que esto huele a nombres desalineados: se aborta en vez de reaplicar
const dryRun = process.argv.includes('--dry-run')

if (!TOKEN) {
  console.error('::error::Falta el secreto SUPABASE_ACCESS_TOKEN del repositorio.')
  process.exit(1)
}

async function query(sql) {
  const res = await fetch(`https://api.supabase.com/v1/projects/${PROJECT_REF}/database/query`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${TOKEN}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ query: sql }),
  })
  const text = await res.text()
  if (!res.ok) throw new Error(`HTTP ${res.status}: ${text}`)
  return JSON.parse(text)
}

const applied = new Set(
  (await query('select name from supabase_migrations.schema_migrations')).map((r) => r.name),
)
const pending = readdirSync(DIR)
  .filter((f) => /^\d{14}_.+\.sql$/.test(f))
  .sort()
  .map((f) => ({ file: f, version: f.slice(0, 14), name: f.slice(15, -4) }))
  .filter((m) => m.version > BASELINE && !applied.has(m.name))

if (pending.length === 0) {
  console.log('No hay migraciones pendientes.')
  process.exit(0)
}
console.log(`Migraciones pendientes: ${pending.map((m) => m.name).join(', ')}`)
if (pending.length > MAX_PENDING) {
  console.error(`::error::Hay ${pending.length} pendientes (máximo ${MAX_PENDING}): revisa que los nombres coinciden con los de producción.`)
  process.exit(1)
}
if (dryRun) process.exit(0)

for (const m of pending) {
  const sql = readFileSync(join(DIR, m.file), 'utf8')
  const tag = `m${Date.now()}`
  const record =
    `insert into supabase_migrations.schema_migrations (version, name, statements) ` +
    `values (to_char(now() at time zone 'utc', 'YYYYMMDDHH24MISS'), $n$${m.name}$n$, array[$${tag}$${sql}$${tag}$])`
  console.log(`::group::${m.name}`)
  await query(`${sql}\n;\n${record};`)
  console.log('Aplicada.')
  console.log('::endgroup::')
}
