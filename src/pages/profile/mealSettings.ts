import { formatDecimal } from '@/lib/decimal'
import {
  DEFAULT_LUNCH_SHARE_PCT,
  DEFAULT_SHAKE_MEAL,
  type Profile,
  type ShakeMeal,
} from '@/lib/profiles'
import type { Food } from '@/lib/foods'
import { normalizeSearch } from '@/lib/text'

const SHAKE_FOOD_HINT = 'whey'

// Ajustes de reparto y batido tal como se escriben en el formulario.
export type MealSettings = {
  lunchShare: string
  shakeEnabled: boolean
  shakeMeal: ShakeMeal
  shakeFoodId: string
  shakeReplacesMeal: boolean
}

// preferred: tiene unidad de ración (cacito) o es una proteína en polvo, lo habitual para un batido.
export type ProteinFood = { id: string; name: string; preferred: boolean }

const POWDER_HINTS = [SHAKE_FOOD_HINT, 'proteina en polvo']

const isPowder = (name: string): boolean => POWDER_HINTS.some((hint) => normalizeSearch(name).includes(hint))

export const toProteinFood = (food: Food): ProteinFood => ({
  id: food.id,
  name: food.name,
  preferred: food.portionUnitId !== null || isPowder(food.name),
})

// Las proteínas entre las que elegir: las de tipo proteína y, siempre, la guardada aunque sea de otro tipo.
export function proteinFoodsOf(foods: Food[], savedFoodId: string | null): ProteinFood[] {
  return foods.filter((food) => food.category === 'protein' || food.id === savedFoodId).map(toProteinFood)
}

export function mealSettingsOf(profile: Profile | null): MealSettings {
  return {
    lunchShare: formatDecimal(profile?.lunchSharePct ?? DEFAULT_LUNCH_SHARE_PCT),
    shakeEnabled: profile?.shakeEnabled ?? false,
    shakeMeal: profile?.shakeMeal ?? DEFAULT_SHAKE_MEAL,
    shakeFoodId: profile?.shakeFoodId ?? '',
    shakeReplacesMeal: profile?.shakeReplacesMeal ?? false,
  }
}

// Al activar el batido sin proteína elegida se propone la primera que parezca una whey.
export const wheyOf = (foods: ProteinFood[]): string =>
  foods.find((food) => normalizeSearch(food.name).includes(SHAKE_FOOD_HINT))?.id ?? ''

