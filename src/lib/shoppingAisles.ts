import type { Food } from '@/lib/foods'
import type { MercadonaAisle } from '@/lib/mercadona'

// Una fila de la lista vista como algo que se coge en un pasillo: solo hace falta qué alimento es.
type AisleRow = { foodId: string }

// Una sección de la tienda (la categoría raíz de Mercadona: «Carne», «Fruta y verdura»…). `id` = raíz; null = el grupo
// del final, con lo que no está vinculado a un producto o cuyo pasillo aún no se conoce.
export type ShoppingAisle<Row extends AisleRow = AisleRow> = { id: number | null; name: string; rows: Row[] }

export const OTHER_AISLE_NAME = 'Otros'

type Section<Row> = { id: number; name: string; position: number | null; rows: Row[] }

const COLLATOR = new Intl.Collator('es')
const byPosition = (a: { position: number | null; name: string }, b: { position: number | null; name: string }) => {
  if (a.position !== b.position) {
    if (a.position === null) return 1
    if (b.position === null) return -1
    return a.position - b.position
  }
  return COLLATOR.compare(a.name, b.name)
}

// Agrupa las filas (ya ordenadas por nombre, orden que se conserva) por sección, en el orden de la tienda online (la
// posición más baja de sus subcategorías; las que aún no la tienen, al final). Lo no vinculado o de un pasillo
// desconocido va en «Otros», el último.
export function groupByAisle<Row extends AisleRow>(
  rows: readonly Row[],
  foods: ReadonlyMap<string, Pick<Food, 'mercadonaProduct'>>,
  aisles: ReadonlyMap<number, MercadonaAisle>,
): ShoppingAisle<Row>[] {
  const sections = new Map<number, Section<Row>>()
  const others: Row[] = []
  for (const row of rows) {
    const categoryId = foods.get(row.foodId)?.mercadonaProduct?.categoryId
    const aisle = categoryId == null ? undefined : aisles.get(categoryId)
    if (!aisle) {
      others.push(row)
      continue
    }
    const section = sections.get(aisle.rootId)
    if (!section) {
      sections.set(aisle.rootId, { id: aisle.rootId, name: aisle.rootName ?? aisle.name, position: aisle.position, rows: [row] })
      continue
    }
    section.rows.push(row)
    if (aisle.position !== null && (section.position === null || aisle.position < section.position)) section.position = aisle.position
  }
  const grouped: ShoppingAisle<Row>[] = [...sections.values()].sort(byPosition).map(({ id, name, rows: inSection }) => ({
    id,
    name,
    rows: inSection,
  }))
  return others.length === 0 ? grouped : [...grouped, { id: null, name: OTHER_AISLE_NAME, rows: others }]
}

// Las secciones con solo las filas que cumplen `keep` (las vacías se quitan).
export function filterAisles<Row extends AisleRow>(
  aisles: readonly ShoppingAisle<Row>[],
  keep: (row: Row) => boolean,
): ShoppingAisle<Row>[] {
  return aisles.flatMap((aisle) => {
    const rows = aisle.rows.filter(keep)
    return rows.length === 0 ? [] : [{ ...aisle, rows }]
  })
}
