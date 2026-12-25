import { ChevronDown, X } from 'lucide-react'
import { Dialog } from 'radix-ui'
import { useCallback, useId, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import { Field } from '@/components/Field'
import { SearchOptionRows } from '@/components/SearchOptionRows'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import { labelOfValue, searchOptions, type SearchOption } from '@/lib/optionSearch'
import { useKeyboardViewport } from '@/lib/useKeyboardViewport'
import { SHEET_MOTION, SHEET_OVERLAY } from '@/components/motion'

// Selector CSS del disparador: las pantallas lo usan para devolver el foco sin depender de los atributos de Radix.
export const SEARCH_SELECT_TRIGGER = '[data-search-select-trigger]'

const DEFAULT_EMPTY_TEXT = 'No hay opciones todavía.'
const MAX_SHEET_HEIGHT = 640

type SearchSelectProps<T extends string> = {
  label: string
  // Algo pequeño junto a la etiqueta (por ejemplo una insignia «Sugerido»).
  labelAddon?: ReactNode
  hint?: string
  // id del mensaje de error del formulario; marca el campo como inválido y lo enlaza.
  errorId?: string
  options: ReadonlyArray<SearchOption<T>>
  value: T
  // `query` es lo buscado (recortado) al elegir: así una opción fijada («Crear…») puede partir de ello.
  onChange: (value: T, query: string) => void
  // Texto del disparador cuando `value` no es ninguna opción (p. ej. '' → «Elige un alimento»).
  placeholder: string
  searchLabel?: string
  // Se muestra cuando no hay ninguna opción suelta y no se ha escrito nada.
  emptyText?: string
  // Controlado y sin disparador: lo abre un botón de fuera (la hoja de «Cambiar» al confirmar).
  sheet?: { open: boolean; onOpenChange: (open: boolean) => void }
  // Lo de abajo solo lo usa el buscador de alimentos; sin ello, el selector se comporta como siempre.
  onQueryChange?: (query: string) => void
  // Para cuando `options` depende de lo escrito y la elegida puede no estar en ellas.
  selectedLabel?: string | null
  renderMedia?: (value: T) => ReactNode
  // Máximo de filas por sección mientras se busca; el resto, con «Ver N más».
  searchLimit?: number
  // Contenido bajo las opciones propias (resultados de fuera) y pie fijo. `close` cierra la hoja.
  extra?: (close: () => void) => ReactNode
  footer?: (close: () => void) => ReactNode
  // Sustituye a «Sin resultados para …»; null = no decir nada.
  noResults?: ReactNode
  // La hoja no cambia de alto al escribir y queda por encima del teclado.
  fixedHeight?: boolean
}

// Selector para listas largas (alimentos, platos): el disparador se ve como un campo y abre una hoja inferior con
// buscador (sin acentos y por palabras), opciones fijas arriba y el resto agrupado.
export function SearchSelect<T extends string>({
  label,
  labelAddon,
  hint,
  errorId,
  options,
  value,
  onChange,
  placeholder,
  searchLabel = 'Buscar',
  emptyText = DEFAULT_EMPTY_TEXT,
  sheet,
  onQueryChange,
  selectedLabel: givenLabel,
  renderMedia,
  searchLimit,
  extra,
  footer,
  noResults,
  fixedHeight = false,
}: SearchSelectProps<T>) {
  const id = useId()
  const labelId = `${id}-label`
  const triggerId = `${id}-trigger`
  const valueId = `${id}-value`
  const hintId = `${id}-hint`
  const inputRef = useRef<HTMLInputElement>(null)
  const listRef = useRef<HTMLDivElement | null>(null)
  const [ownOpen, setOwnOpen] = useState(false)
  const open = sheet ? sheet.open : ownOpen
  const setOpen = sheet ? sheet.onOpenChange : setOwnOpen
  const [query, setQueryState] = useState('')
  const keyboard = useKeyboardViewport(open && fixedHeight)
  const setQuery = (next: string) => {
    setQueryState(next)
    onQueryChange?.(next)
    if (listRef.current) listRef.current.scrollTop = 0
  }

  // Nada se filtra con la hoja cerrada: la pantalla puede repintarse a cada tecla de otro campo.
  const sections = useMemo(() => (open ? searchOptions(options, query) : []), [options, query, open])
  const looseOptions = sections.flatMap((section) => section.options.filter((option) => !option.pinned))
  const hasLooseOptions = options.some((option) => !option.pinned)
  const trimmed = query.trim()
  const selectedLabel = givenLabel === undefined ? labelOfValue(options, value) : givenLabel

  // Al abrir (la búsqueda siempre empieza vacía) la elegida se centra en la lista; tras pintar, para que exista su fila.
  const scrollToSelected = useCallback((node: HTMLDivElement | null) => {
    listRef.current = node
    if (!node) return
    requestAnimationFrame(() => {
      node.querySelector('[aria-current="true"]')?.scrollIntoView?.({ block: 'center' })
    })
  }, [])

  function handleOpenChange(next: boolean) {
    if (next) setQuery('')
    setOpen(next)
  }

  const close = () => setOpen(false)

  function choose(next: T) {
    onChange(next, trimmed)
    close()
  }

  function handleSearchKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key !== 'Enter') return
    event.preventDefault()
    if (looseOptions.length === 1) choose(looseOptions[0].value)
  }

  return (
    <div className={sheet ? undefined : 'flex flex-col gap-1.5'}>
      {!sheet && (
        <div className="flex items-center gap-2">
          <Label id={labelId} htmlFor={triggerId}>
            {label}
          </Label>
          {labelAddon}
        </div>
      )}
      <Dialog.Root open={open} onOpenChange={handleOpenChange}>
        {!sheet && (
          <div className="relative">
            <Dialog.Trigger asChild>
              <button
                type="button"
                id={triggerId}
                data-search-select-trigger=""
                aria-labelledby={`${labelId} ${valueId}`}
                aria-describedby={[hint ? hintId : null, errorId].filter(Boolean).join(' ') || undefined}
                aria-invalid={errorId ? true : undefined}
                className="flex h-11 w-full min-w-0 items-center rounded-control border border-field-border bg-background py-1 pr-10 pl-3 text-left text-body transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-solid focus-visible:outline-ring"
              >
                <span id={valueId} className={`truncate ${selectedLabel === null ? 'text-muted-foreground' : ''}`}>{selectedLabel ?? placeholder}</span>
              </button>
            </Dialog.Trigger>
            <ChevronDown
              className="pointer-events-none absolute top-1/2 right-3 size-5 -translate-y-1/2 text-muted-foreground"
              strokeWidth={1.9}
              aria-hidden
            />
          </div>
        )}
        <Dialog.Portal>
          <Dialog.Overlay className={SHEET_OVERLAY} />
          <Dialog.Content
            onOpenAutoFocus={(event) => {
              event.preventDefault()
              inputRef.current?.focus()
            }}
            className={`${SHEET_MOTION} fixed inset-x-0 bottom-0 z-50 mx-auto flex max-h-[85dvh] max-w-[560px] flex-col gap-3 rounded-t-sheet bg-card p-4 pb-[max(1rem,env(safe-area-inset-bottom))] shadow-flotante ${fixedHeight ? 'h-[min(85dvh,640px)]' : ''}`}
            style={keyboard ? { bottom: keyboard.bottom, height: Math.min(keyboard.height, MAX_SHEET_HEIGHT), maxHeight: keyboard.height } : undefined}
          >
            <div className="flex items-center justify-between gap-2">
              <Dialog.Title className="text-section">{label}</Dialog.Title>
              <Dialog.Close asChild>
                <Button type="button" size="icon" variant="outline" aria-label="Cerrar">
                  <X strokeWidth={1.9} aria-hidden />
                </Button>
              </Dialog.Close>
            </div>
            <Dialog.Description className="sr-only">Escribe para filtrar y toca una opción.</Dialog.Description>
            <Field
              ref={inputRef}
              label={searchLabel}
              type="text"
              inputMode="search"
              autoComplete="off"
              enterKeyHint="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              onKeyDown={handleSearchKeyDown}
            />
            <div ref={scrollToSelected} className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
              {sections.map((section) => (
                <SearchOptionRows
                  key={section.title ?? (section.options[0]?.pinned ? 'pinned' : 'loose')}
                  section={section}
                  separated={section.options[0]?.pinned === true && sections.length > 1}
                  value={value}
                  onChoose={choose}
                  renderMedia={renderMedia}
                  limit={trimmed === '' ? undefined : searchLimit}
                  query={trimmed}
                />
              ))}
              <div aria-live="polite" className="empty:hidden">
                {trimmed === '' && !hasLooseOptions && <p className="px-2 pt-2 text-body text-muted-foreground">{emptyText}</p>}
                {trimmed !== '' && looseOptions.length === 0 && noResults === undefined && (
                  <p className="px-2 pt-2 text-body text-muted-foreground">Sin resultados para «{trimmed}»</p>
                )}
                {trimmed !== '' && looseOptions.length === 0 && noResults && (
                  <p className="px-2 pt-2 text-body text-muted-foreground">{noResults}</p>
                )}
              </div>
              {extra?.(close)}
            </div>
            {footer?.(close)}
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
      {hint && !sheet && (
        <p id={hintId} className="text-label font-normal text-muted-foreground">
          {hint}
        </p>
      )}
    </div>
  )
}
