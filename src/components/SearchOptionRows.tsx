import { Check, Plus } from 'lucide-react'
import type { ReactNode } from 'react'
import { MoreButton } from '@/components/MoreButton'
import { useShowMore } from '@/components/useShowMore'
import type { OptionSection } from '@/lib/optionSearch'

type SearchOptionRowsProps<T extends string> = {
  section: OptionSection<T>
  separated: boolean
  value: T
  onChoose: (value: T) => void
  // Miniatura o icono delante del nombre.
  renderMedia?: (value: T) => ReactNode
  // Filas que se enseñan antes de «Ver N más»; sin él, todas.
  limit?: number
  // Lo buscado: con otra búsqueda la lista vuelve a recortarse.
  query: string
}

// Una sección de opciones de `SearchSelect`, con su título y, si hace falta, recortada.
export function SearchOptionRows<T extends string>({ section, separated, value, onChoose, renderMedia, limit, query }: SearchOptionRowsProps<T>) {
  const pinned = section.options[0]?.pinned === true
  const listLabel = section.title ?? (pinned ? 'Acciones' : 'Opciones')
  const { shown, hidden, listRef, showAll } = useShowMore(section.options, pinned ? undefined : limit, query)
  return (
    <>
      {section.title && <p className="mt-2 px-2 text-section">{section.title}</p>}
      <ul ref={listRef} aria-label={listLabel} className={`flex flex-col ${renderMedia ? '' : 'gap-1'} ${separated ? 'mb-2 border-b border-border pb-2' : ''}`}>
        {shown.map((option) => {
          const selected = option.value === value
          const media = renderMedia?.(option.value)
          return (
            <li key={option.value}>
              <button
                type="button"
                aria-current={selected ? 'true' : undefined}
                onClick={() => onChoose(option.value)}
                className={`flex w-full items-center gap-3 rounded-inner px-2 text-left text-body focus-visible:-outline-offset-2 focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-ring ${renderMedia ? 'min-h-14 py-1.5 leading-tight font-semibold' : 'min-h-12 py-2'} ${pinned ? 'font-[650] text-primary' : ''} ${selected ? 'bg-muted ring-2 ring-ring ring-inset' : ''}`}
              >
                {option.icon === 'plus' && <Plus className="size-5 shrink-0" strokeWidth={1.9} aria-hidden />}
                {media}
                <span className="min-w-0 flex-1">
                  {option.label}
                  {option.detail && <span className="block text-label font-normal text-muted-foreground">{option.detail}</span>}
                </span>
                {selected && <Check className="size-5 shrink-0 text-primary" strokeWidth={1.9} aria-hidden />}
              </button>
            </li>
          )
        })}
      </ul>
      {hidden > 0 && <MoreButton count={hidden} onClick={showAll} />}
    </>
  )
}
