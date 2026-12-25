import { ChevronRight, ListTodo, Snowflake, TriangleAlert } from 'lucide-react'
import { Link } from 'react-router'
import { warningsFragment, type DayWarning } from '@/lib/dayWarnings'
import { missingFragments } from '@/lib/missingShopping'
import { pendingOf } from '@/lib/pendingMeals'
import { thawHeadline, type ThawReminder } from '@/lib/thawReminders'
import { cn } from '@/lib/utils'
import { pendingPath, type DayScope } from '@/routes/paths'
import { useMissingShopping } from './useMissingShopping'
import { usePendingMeals } from './usePendingMeals'

const capitalize = (text: string) => text.charAt(0).toUpperCase() + text.slice(1)
const plural = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`

type Props = {
  householdId: string
  today: string
  // Cosas que sacar del congelador (ya calculadas por «Hoy»).
  thaw: ThawReminder[]
  // Avisos de la dieta de hoy (proteína que falta, batido sin añadir).
  warnings: DayWarning[]
  // Cambia al confirmar o deshacer una comida: recuenta las pendientes.
  reloadKey: number
  // Cambia con lo que hay en casa (p. ej. al dar un envase por acabado): recuenta lo que falta comprar.
  stockKey?: string
  // La vista de «Hoy», que «Pendientes» conserva.
  scope: DayScope
  // En «Mi día», quien mira: solo cuentan sus comidas. null = las de la casa.
  userId: string | null
  // Quien mira, en cualquier vista: a esa persona se le habla de tú.
  selfId: string | null
}

// Una sola fila hacia «Pendientes», flotante encima de la lista (sticky) para que no se pase por alto: lo que hay que
// descongelar, lo que falta comprar y las comidas por confirmar. Sin nada, no sale.
export function PendingSummary({ householdId, today, thaw, warnings, reloadKey, stockKey = '', scope, userId, selfId }: Props) {
  const state = usePendingMeals(householdId, today, reloadKey)
  // Lo que falta comprar para hoy y mañana, con el mismo cálculo que la notificación: si se descarta, aquí sigue.
  const { missing } = useMissingShopping(householdId, today, userId, `${reloadKey}|${stockKey}`)
  const missingTexts = missingFragments(missing)
  // Si no se pueden cargar las comidas, la fila se queda con lo que ya se sabe (o no sale).
  const mealCount = state.status === 'ready' ? pendingOf(state.meals, userId).length : 0
  const hasThaw = thaw.length > 0
  const warningText = warningsFragment(warnings, selfId)
  if (!hasThaw && !warningText && missingTexts.length === 0 && mealCount === 0) return null

  // Por prioridad: descongelar, lo que falta comprar, avisos de la dieta, comidas. El primero va en negrita y con
  // mayúscula. Al tocar la fila, «Pendientes» enseña el detalle de lo que falta.
  const fragments = [
    hasThaw ? thawHeadline(thaw) : null,
    ...missingTexts,
    warningText,
    mealCount > 0 ? `${plural(mealCount, 'comida', 'comidas')} por confirmar de días anteriores` : null,
  ].filter((text): text is string => text !== null)
  const [first, ...rest] = fragments
  const alert = hasThaw || warningText !== null || missingTexts.length > 0
  const Icon = hasThaw ? Snowflake : warningText || missingTexts.length > 0 ? TriangleAlert : ListTodo
  return (
    <Link
      to={pendingPath(scope)}
      className={cn(
        // El mismo margen superior que usa la barra inferior flotante para la zona segura; z-10 por encima de las tarjetas.
        'sticky top-[calc(8px+max(env(safe-area-inset-top),var(--safe-area-inset-top,0px)))] z-10 flex min-h-12 items-center gap-2 rounded-card px-3 py-2.5 text-[13.5px] shadow-flotante focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-solid focus-visible:outline-ring',
        alert ? 'bg-warning-soft text-warning-foreground' : 'bg-card text-card-foreground dark:ring-1 dark:ring-border',
      )}
    >
      <Icon className="size-5 shrink-0" strokeWidth={1.9} aria-hidden />
      <span className="min-w-0 flex-1">
        <strong>{capitalize(first)}</strong>
        {rest.map((text) => ` · ${text}`).join('')}
        <span className="sr-only"> · Ver pendientes</span>
      </span>
      <ChevronRight className="size-5 shrink-0" strokeWidth={1.9} aria-hidden />
    </Link>
  )
}
