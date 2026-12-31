import { Ellipsis } from 'lucide-react'
import { Fragment, useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { Link } from 'react-router'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'

export type RowMenuItem = {
  label: string
  // Una acción, o una dirección (un enlace de verdad: se puede abrir aparte).
  onSelect?: () => void
  to?: string
  destructive?: boolean
  // Lo que oye el lector tras la palabra visible; por defecto el nombre de la fila (vacío = nada).
  srName?: string
  // Las acciones seguidas del mismo grupo van en una línea, con su nombre delante (p. ej. una línea por persona).
  group?: { id: string; label: string; icon?: ReactNode }
  // Abre un grupo nuevo: una línea por encima.
  separatorBefore?: boolean
  // Delante del texto (p. ej. la lupa de «Buscar en el plan»).
  icon?: ReactNode
  // Lo que viaja en el historial al seguir `to`.
  state?: unknown
  // Una segunda línea, que explica lo que hace.
  hint?: string
  // Tras elegirlo, el foco vuelve al botón del menú (si lo elegido no abre nada).
  returnFocus?: boolean
}

// Parte la lista en tramos: cada grupo seguido y las acciones sueltas.
function sectionsOf(items: RowMenuItem[]) {
  return items.reduce<{ group: RowMenuItem['group']; items: RowMenuItem[] }[]>((sections, item) => {
    const last = sections.at(-1)
    if (last && last.group?.id === item.group?.id) last.items.push(item)
    else sections.push({ group: item.group, items: [item] })
    return sections
  }, [])
}

type Props = {
  // De qué fila es: «Quitar» suena «Quitar Pechuga de pollo» al lector de pantalla.
  name: string
  items: RowMenuItem[]
  // Para quien abre el menú desde un sitio con otro nombre: «Más acciones de…».
  label?: string
  // Atributos extra del botón «⋯» (p. ej. un `data-` para devolverle el foco desde otra pantalla).
  triggerProps?: Record<`data-${string}`, string>
  // En una cabecera de pantalla, el «⋯» va con contorno, como el botón de al lado.
  triggerVariant?: 'ghost' | 'outline'
  // Otro botón en lugar del «⋯» (p. ej. una etiqueta): su contenido y sus clases; su nombre es lo que dice.
  trigger?: { className: string; content: (open: boolean) => ReactNode }
}

// El menú «⋯» de una fila o tarjeta: una sola puerta de 44 px para las acciones que no son la principal.
export function RowMenu({ name, items, label = `Más acciones de ${name}`, triggerProps, triggerVariant = 'ghost', trigger: custom }: Props) {
  const [open, setOpen] = useState(false)
  const root = useRef<HTMLDivElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  const menuId = useId()

  useEffect(() => {
    if (!open) return
    root.current?.querySelector<HTMLElement>('[role="menuitem"]')?.focus()
    const away = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false)
    }
    document.addEventListener('pointerdown', away)
    return () => document.removeEventListener('pointerdown', away)
  }, [open])

  const close = () => {
    setOpen(false)
    trigger.current?.focus()
  }

  const onKeyDown = (event: React.KeyboardEvent) => {
    if (event.key === 'Escape') {
      event.stopPropagation()
      close()
      return
    }
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return
    event.preventDefault()
    const all = [...(root.current?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? [])]
    const at = all.indexOf(document.activeElement as HTMLElement)
    const next = event.key === 'ArrowDown' ? (at + 1) % all.length : (at - 1 + all.length) % all.length
    all[next]?.focus()
  }

  const toggle = () => setOpen((current) => !current)
  const popup = { 'aria-haspopup': 'menu' as const, 'aria-expanded': open, 'aria-controls': open ? menuId : undefined }

  const entry = (item: RowMenuItem, grouped: boolean) => {
    const className = cn(
      'flex min-h-11 items-center rounded-control text-left text-body font-[650] hover:bg-muted focus-visible:bg-muted focus-visible:outline-none',
      grouped ? 'justify-center px-2 whitespace-nowrap text-primary' : 'px-3 break-words',
      item.icon && 'gap-2.5',
      item.hint && 'flex-col items-start justify-center py-2',
      item.destructive && !grouped && 'text-destructive',
    )
    const text = (
      <>
        {item.icon}
        {item.label}
        {(item.srName ?? name) !== '' && <span className="sr-only"> {item.srName ?? name}</span>}
        {item.hint && <span className="text-label font-normal text-muted-foreground">{item.hint}</span>}
      </>
    )
    return item.to ? (
      <Link key={item.label} to={item.to} state={item.state} role="menuitem" className={className} onClick={() => setOpen(false)}>
        {text}
      </Link>
    ) : (
      <button
        key={item.label}
        type="button"
        role="menuitem"
        className={className}
        onClick={() => {
          if (item.returnFocus) close()
          else setOpen(false)
          item.onSelect?.()
        }}
      >
        {text}
      </button>
    )
  }

  return (
    <div ref={root} className="relative shrink-0" onKeyDown={onKeyDown}>
      {custom ? (
        <button ref={trigger} type="button" {...popup} className={custom.className} onClick={toggle}>
          {custom.content(open)}
        </button>
      ) : (
        <Button
          ref={trigger}
          type="button"
          variant={triggerVariant}
          size="icon"
          {...triggerProps}
          {...popup}
          aria-label={label}
          onClick={toggle}
        >
          <Ellipsis className="size-5" strokeWidth={1.9} aria-hidden />
        </Button>
      )}
      {open && (
        <div
          id={menuId}
          role="menu"
          aria-label={label}
          className="absolute right-0 top-full z-20 mt-1 flex w-max max-w-[min(18rem,calc(100vw-3rem))] min-w-40 flex-col rounded-inner bg-card p-1 shadow-flotante ring-1 ring-border origin-top-right animate-in fade-in-0 duration-150 ease-enter motion-safe:zoom-in-95"
        >
          {sectionsOf(items).map(({ group, items: entries }, index, sections) =>
            group ? (
              <div key={group.id} role="group" aria-label={group.label} className="flex items-center gap-2 pl-2">
                {group.icon}
                <span className="mr-auto min-w-0 pr-3 text-body font-bold break-words">{group.label}</span>
                {entries.map((item) => entry(item, true))}
              </div>
            ) : (
              <Fragment key={entries[0].label}>
                {entries.map((item, position) => (
                  <Fragment key={item.label}>
                    {(item.separatorBefore || (position === 0 && sections[index - 1]?.group)) && (
                      <div role="separator" className="mx-3 my-1 h-px bg-border" />
                    )}
                    {entry(item, false)}
                  </Fragment>
                ))}
              </Fragment>
            ),
          )}
        </div>
      )}
    </div>
  )
}
