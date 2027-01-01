import { addDays, daysBetween, todayISO } from '@/lib/dates'
import type { FoodPresence } from '@/lib/foodPresence'
import type { Food } from '@/lib/foods'

// «Dura en casa» (#280): los alimentos «hay / no hay» con `open_days` se revisan pasados esos días desde la última
// renovación (`changed_at`: cada compra o «Sigue habiendo»). No es una caducidad: con lotes mezclados no se sabe qué
// pieza es vieja. La misma regla está en SQL (`private.missing_items`, 20270219120000_presence_keeps.sql).
export type PresenceAge = { days: number; limit: number; stale: boolean; deadline: string }

type AgedFood = Pick<Food, 'stockMode' | 'openDays'> & { household?: boolean }

export function presenceAge(food: AgedFood | undefined, presence: FoodPresence | undefined, today: string): PresenceAge | null {
  if (!food || food.stockMode !== 'presence' || food.household || food.openDays === null) return null
  if (!presence?.inStock || !presence.changedAt) return null
  const renewed = todayISO(new Date(presence.changedAt))
  const days = Math.max(0, daysBetween(renewed, today))
  return { days, limit: food.openDays, stale: days > food.openDays, deadline: addDays(renewed, food.openDays) }
}

// Hay en casa y cuenta: lo pasado de días deja de cubrir lo que pide el plan.
export function coversNeed(food: AgedFood | undefined, presence: FoodPresence | undefined, today: string): boolean {
  return presence?.inStock === true && presenceAge(food, presence, today)?.stale !== true
}

const daysText = (days: number) => (days === 1 ? '1 día' : `${days} días`)

export const staleText = (days: number): string => `Lleva ${daysText(days)} sin renovarse, revísalo`

export function renewedText(days: number): string {
  if (days === 0) return 'Renovado hoy'
  if (days === 1) return 'Renovado ayer'
  return `Renovado hace ${daysText(days)}`
}

export type StaleFood = { food: Food; days: number }

// Lo que toca revisar, lo que más lleva primero.
export function staleFoods(foods: Iterable<Food>, presence: ReadonlyMap<string, FoodPresence>, today: string): StaleFood[] {
  return [...foods]
    .flatMap((food) => {
      const age = presenceAge(food, presence.get(food.id), today)
      return age?.stale ? [{ food, days: age.days }] : []
    })
    .sort((a, b) => b.days - a.days || a.food.name.localeCompare(b.food.name, 'es'))
}
