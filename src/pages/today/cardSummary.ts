// Lo que dice la cabecera de una tarjeta plegada al confirmar (#361).
export type CardSummary = {
  // «Comió · 2 cambios», «Fuera · normal», «Otra cosa»…
  status: string
  // Lo comido, en una línea (se recorta a dos).
  list: string | null
  error: string | null
  // Solo con «otra cosa», que abierta enseña las kcal dentro.
  kcal: number | null
}

// Una fila de la tarjeta: lo que se propuso y lo que hay escrito. `grams` null = cantidad no válida.
export type CardRow = {
  name: string
  // La cantidad con su unidad, como la enseña el campo.
  shown: string
  grams: number | null
  planned: number
  // Quitada o cambiada por otra: cuenta un cambio y no sale en la lista.
  removed?: boolean
  // La clave de la fila, para saber qué sustituye un añadido.
  key?: string
  // Añadido en lugar de esta otra fila: el cambio ya se cuenta en la sustituida.
  replaces?: string
  added?: boolean
}

const SAME_GRAMS = 0.05

export function summarizeRows(rows: CardRow[]): { changes: number; list: string | null; invalid: string | null } {
  const removed = new Set(rows.flatMap((row) => (row.removed && row.key ? [row.key] : [])))
  let changes = 0
  let invalid: string | null = null
  const parts: string[] = []
  for (const row of rows) {
    if (row.removed) {
      changes += 1
      continue
    }
    if (row.added) {
      if (!row.replaces || !removed.has(row.replaces)) changes += 1
    } else if (row.grams === null || Math.abs(row.grams - row.planned) > SAME_GRAMS) {
      changes += 1
    }
    if (row.grams === null) invalid ??= row.name
    else if (row.grams > 0) parts.push(`${row.name} ${row.shown}`)
  }
  return { changes, list: parts.length > 0 ? parts.join(', ') : null, invalid }
}

export function eatenStatus(first: boolean, changes: number): string {
  const verb = first ? 'Comí' : 'Comió'
  return changes === 0 ? `${verb} lo del plan` : `${verb} · ${changes} ${changes === 1 ? 'cambio' : 'cambios'}`
}
