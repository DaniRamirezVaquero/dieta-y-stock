import { matchesQuery } from '@/lib/text'

export type SearchOption<T extends string> = {
  value: T
  label: string
  // Título del grupo; las opciones sin grupo van primero, sin título.
  group?: string
  // Siempre visible, arriba y sin filtrar (p. ej. «Crear «X»», «No meter en el stock»).
  pinned?: boolean
  // Icono de una opción fija: «plus» marca las que crean algo nuevo.
  icon?: 'plus'
  // Sale en cualquier búsqueda aunque el nombre no coincida (ha coincidido por otra cosa).
  forced?: boolean
  // Segunda línea, en gris.
  detail?: string
}

export type OptionSection<T extends string> = { title: string | null; options: SearchOption<T>[] }

// Fijas → sin grupo → grupos en orden de primera aparición; las secciones vacías desaparecen.
export function searchOptions<T extends string>(options: ReadonlyArray<SearchOption<T>>, query: string): OptionSection<T>[] {
  const pinned = options.filter((option) => option.pinned)
  // Sin búsqueda no hay nada que filtrar (ahorra normalizar cada etiqueta).
  const hasQuery = query.trim() !== ''
  const matching = options.filter((option) => !option.pinned && (!hasQuery || option.forced || matchesQuery(option.label, query)))
  const titles = [...new Set(matching.flatMap((option) => (option.group === undefined ? [] : [option.group])))]
  const sections: OptionSection<T>[] = [
    { title: null, options: pinned },
    { title: null, options: matching.filter((option) => option.group === undefined) },
    ...titles.map((title) => ({ title, options: matching.filter((option) => option.group === title) })),
  ]
  return sections.filter((section) => section.options.length > 0)
}

export function labelOfValue<T extends string>(options: ReadonlyArray<SearchOption<T>>, value: T): string | null {
  return options.find((option) => option.value === value)?.label ?? null
}
