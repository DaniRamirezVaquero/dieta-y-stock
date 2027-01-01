import { Beef, ChevronRight, ChevronUp, Clock, Flame, ListTodo, PackageSearch, ShoppingBasket, Snowflake, type LucideIcon } from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { Link } from 'react-router'
import { Appear } from '@/components/Appear'
import { useHeightTransition } from '@/components/useHeightTransition'
import { scrollBehavior } from '@/components/motion'
import { Notice } from '@/components/Notice'
import type { Compensation } from '@/lib/compensation'
import type { DayWarning } from '@/lib/dayWarnings'
import type { MealType } from '@/lib/dietLabels'
import { pendingOf } from '@/lib/pendingMeals'
import type { ThawReminder } from '@/lib/thawReminders'
import { todayNotices, type NoticeKind, type TodayNotice } from '@/lib/todayNotices'
import { cn } from '@/lib/utils'
import type { MissingShopping } from '@/lib/missingShopping'
import { pendingPath, type DayScope } from '@/routes/paths'
import type { PendingMealsState } from './usePendingMeals'

const MAX_ROWS = 3

const ICONS: Record<NoticeKind, LucideIcon> = {
  thaw: Snowflake,
  missing: ShoppingBasket,
  excess: Flame,
  protein: Beef,
  shake: Beef,
  meals: ListTodo,
  scraps: PackageSearch,
  stale: Clock,
}

type Props = {
  today: string
  // Las comidas pendientes y lo que falta comprar los carga «Hoy», que espera a tenerlos para pintarse de una vez.
  meals: PendingMealsState
  missing: MissingShopping
  // Cosas que sacar del congelador (ya calculadas por «Hoy»).
  thaw: ThawReminder[]
  // Avisos de la dieta de hoy (proteína que falta, batido sin añadir).
  warnings: DayWarning[]
  // Nombres de los restos del stock por revisar (issue 420); son de la casa.
  scraps?: string[]
  // Lo «hay / no hay» por revisar (#280).
  stale?: Array<{ name: string; days: number }>
  // La propuesta de aligerar de quien mira, si está en la pantalla.
  offer?: Compensation | null
  // Los destinos que están en la propia «Hoy».
  onLighten?: () => void
  onMeal?: (meal: MealType) => void
  // La vista de «Hoy», que «Pendientes» conserva.
  scope: DayScope
  // En «Mi día», quien mira: solo cuentan sus comidas. null = las de la casa.
  userId: string | null
  // Quien mira, en cualquier vista: a esa persona se le habla de tú.
  selfId: string | null
}

// La lista ha salido por arriba de la pantalla.
function useScrolledPast(node: HTMLElement | null): boolean {
  const [past, setPast] = useState(false)
  useEffect(() => {
    if (!node || typeof IntersectionObserver === 'undefined') return
    const observer = new IntersectionObserver((entries) => {
      const entry = entries.at(-1)
      if (entry) setPast(!entry.isIntersecting && entry.boundingClientRect.top < 0)
    })
    observer.observe(node)
    return () => observer.disconnect()
  }, [node])
  return node !== null && past
}

// La línea fija: el aviso más urgente en una sola línea; al tocarla se sube a la lista. No ocupa sitio en el flujo.
function StickyLine({ notices, shown, onUp }: { notices: TodayNotice[]; shown: boolean; onUp: () => void }) {
  const [first] = notices
  const Icon = ICONS[first.kind]
  const more = notices.length - 1
  return (
    // `-mb-2` anula el hueco que la columna de «Hoy» pondría tras un elemento sin altura.
    <div inert={!shown} className="sticky top-(--notice-top) z-10 -mb-2 h-0">
      {shown && (
        <button
          type="button"
          onClick={onUp}
          className="flex h-12 w-full animate-in items-center gap-2.5 rounded-card bg-card px-3 text-left text-card-foreground shadow-flotante fade-in-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-solid focus-visible:outline-ring dark:ring-1 dark:ring-border"
        >
          <span
            className={cn(
              'flex size-8 shrink-0 items-center justify-center rounded-full',
              first.level === 'attention' ? 'bg-warning-soft text-warning' : 'bg-secondary text-muted-foreground',
            )}
          >
            <Icon className="size-5" strokeWidth={1.9} aria-hidden />
          </span>
          <span className="min-w-0 flex-1 truncate text-body font-[650] tabular-nums">{first.title}</span>
          {more > 0 && (
            <>
              <span aria-hidden className="shrink-0 rounded-full bg-secondary px-2 py-0.5 text-label tabular-nums">
                +{more}
              </span>
              <span className="sr-only"> y {more === 1 ? '1 aviso más' : `${more} avisos más`}</span>
            </>
          )}
          <span className="sr-only">. Subir a los avisos</span>
          <ChevronUp className="size-5 shrink-0 text-muted-foreground" strokeWidth={1.9} aria-hidden />
        </button>
      )}
    </div>
  )
}

// Los avisos de «Hoy», una fila por asunto y cada una a su arreglo. Con más de tres, el resto está en «Pendientes».
// Sin nada, no sale.
export function PendingSummary(props: Props) {
  const { today, meals, missing, thaw, warnings, offer = null, scraps, stale, onLighten, onMeal, scope, userId, selfId } = props
  const [section, setSection] = useState<HTMLElement | null>(null)
  const past = useScrolledPast(section)
  const list = useRef<HTMLElement | null>(null)
  const listRef = useCallback((node: HTMLElement | null) => {
    list.current = node
    setSection(node)
  }, [])
  // Si no se pueden cargar las comidas, la lista se queda con lo que ya se sabe (o no sale).
  const mealCount = meals.status === 'ready' ? pendingOf(meals.meals, userId).length : 0
  const notices = todayNotices({ thaw, missing, offer, warnings, mealCount, scraps, stale, selfId, today, scope })
  // Al irse o llegar una fila (aceptar «Aligerar»), lo de debajo sube poco a poco (issue 461).
  useHeightTransition(list, notices.map((notice) => notice.key).join('|'), 300)

  const up = () => {
    section?.scrollIntoView?.({ block: 'start', behavior: scrollBehavior() })
    section?.querySelector<HTMLElement>('a, button')?.focus({ preventScroll: true })
  }
  const rowProps = ({ target }: TodayNotice) => {
    if (target.type === 'path') return { to: target.to }
    if (target.type === 'compensation') return { onClick: () => onLighten?.() }
    return { onClick: () => onMeal?.(target.meal) }
  }

  return (
    <>
      {notices.length > 0 && <StickyLine notices={notices} shown={past} onUp={up} />}
      <Appear show={notices.length > 0} slow shadow>
      <section
        ref={listRef}
        aria-label="Avisos de hoy"
        className="scroll-mt-(--notice-top) overflow-hidden rounded-card bg-card text-card-foreground shadow-recipiente dark:ring-1 dark:ring-border"
      >
        <ul className="flex flex-col divide-y divide-border">
          {notices.slice(0, MAX_ROWS).map((notice) => (
            <li key={notice.key}>
              <Notice
                icon={ICONS[notice.kind]}
                level={notice.level}
                title={notice.title}
                detail={notice.detail}
                clamp
                className="min-h-14 rounded-none px-3 py-2.5"
                {...rowProps(notice)}
              />
            </li>
          ))}
        </ul>
        {notices.length > MAX_ROWS && (
          <Link
            to={pendingPath(scope)}
            className="flex min-h-11 items-center justify-between gap-2.5 border-t border-border pr-3 pl-[58px] text-body font-[650] text-primary focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-solid focus-visible:outline-ring"
          >
            Ver los {notices.length} avisos
            <ChevronRight className="size-5 shrink-0" strokeWidth={1.9} aria-hidden />
          </Link>
        )}
      </section>
      </Appear>
    </>
  )
}
