import { describe, expect, it } from 'vitest'
import { IMPORT_STALE, catalogErrorMessage, importErrorMessage } from './catalogErrors'

describe('catalogErrorMessage', () => {
  it('traduce la clave de una RPC', () => {
    expect(catalogErrorMessage({ message: 'not_member' })).toContain('No perteneces')
  })
  it('traduce el constraint citado por Postgres', () => {
    const message = 'duplicate key value violates unique constraint "foods_household_name_key"'
    expect(catalogErrorMessage({ message })).toBe('Ya tienes un alimento con ese nombre.')
  })
  it('traduce el borrado de un alimento usado', () => {
    const message = 'violates foreign key constraint "dish_ingredients_food_fkey"'
    expect(catalogErrorMessage({ message })).toContain('Lo usa algún plato')
  })
  it('confirmation_changed habla de lo que salió o se guardó', () => {
    expect(catalogErrorMessage({ message: 'confirmation_changed' })).toBe(
      'Algo de lo que salió o se guardó ya ha cambiado en el stock: corrígelo desde Stock.',
    )
  })
  it('traduce las claves de las dietas', () => {
    expect(catalogErrorMessage({ message: 'unique constraint "diets_household_start_key"' })).toContain('empieza ese día')
    expect(catalogErrorMessage({ message: 'invalid_diet' })).toContain('semanas')
    expect(catalogErrorMessage({ message: 'constraint "diet_option_items_dish_fkey"' })).toBe('Lo usa alguna dieta u opción propia. Quítalo de ahí antes de borrarlo.')
    expect(catalogErrorMessage({ message: 'constraint "diet_option_items_food_fkey"' })).toBe('Lo usa alguna dieta u opción propia. Quítalo de ahí antes de borrarlo.')
    expect(catalogErrorMessage({ message: 'constraint "diet_option_items_unit_fkey"' })).toContain('Esa unidad la usa alguna dieta')
    expect(catalogErrorMessage({ message: 'last_option' })).toContain('única opción')
  })
  it('traduce las claves del plan', () => {
    expect(catalogErrorMessage({ message: 'invalid_choice' })).toContain('guardar el plan')
    expect(catalogErrorMessage({ message: 'invalid_batch' })).toContain('dos comidas')
    expect(catalogErrorMessage({ message: 'constraint "cooking_batch_meals_pkey"' })).toContain('otra tanda')
    expect(catalogErrorMessage({ message: 'constraint "plan_away_member_fkey"' })).toContain('ya no está')
    expect(catalogErrorMessage({ message: 'constraint "plan_away_rules_member_fkey"' })).toContain('ya no está')
    expect(catalogErrorMessage({ message: 'constraint "plan_away_rules_weekdays_check"' })).toContain('un día')
    expect(catalogErrorMessage({ message: 'constraint "plan_away_rules_dates_check"' })).toContain('«Hasta»')
    expect(catalogErrorMessage({ message: 'invalid_away' })).toContain('Recarga el plan')
    expect(catalogErrorMessage({ message: 'constraint "plan_choices_option_fkey"' })).toContain('Recarga el plan')
    expect(catalogErrorMessage({ message: 'constraint "cooking_batches_dish_fkey"' })).toContain('Deshaz la tanda')
  })
  it('traduce las claves del stock y del formato de compra', () => {
    expect(catalogErrorMessage({ message: 'invalid_stock' })).toContain('Esa cantidad no vale')
    expect(catalogErrorMessage({ message: 'stock_changed' })).toContain('ajústala desde Stock')
    expect(catalogErrorMessage({ message: 'purchase_unit_missing' })).toContain('formato de compra')
  })
  it('busca también por código', () => {
    expect(catalogErrorMessage({ code: 'not_found' })).toContain('Ya no existe')
    expect(catalogErrorMessage({ message: 'portion_unit_missing' })).toContain('unidad de ración')
  })
  it('usa un mensaje genérico para lo desconocido o nulo', () => {
    expect(catalogErrorMessage({ message: 'boom' })).toBe('No se ha podido guardar. Inténtalo de nuevo.')
    expect(catalogErrorMessage(null)).toBe('No se ha podido guardar. Inténtalo de nuevo.')
  })
})

describe('importErrorMessage', () => {
  it('una FK rota al importar no habla de borrar', () => {
    for (const message of [
      'violates foreign key constraint "diet_option_items_dish_fkey"',
      'violates foreign key constraint "dish_ingredients_food_fkey"',
      'violates foreign key constraint "diet_option_items_unit_fkey"',
    ]) {
      expect(importErrorMessage({ message })).toBe(IMPORT_STALE)
    }
    expect(importErrorMessage({ code: '23503', message: 'otra cosa' })).toBe(IMPORT_STALE)
    expect(IMPORT_STALE).not.toContain('Borra')
  })
  it('el resto de errores se traducen como siempre', () => {
    expect(importErrorMessage({ message: 'unique constraint "diets_household_start_key"' })).toContain('empieza ese día')
    expect(importErrorMessage({ message: 'boom' })).toBe('No se ha podido guardar. Inténtalo de nuevo.')
    expect(importErrorMessage(null)).toBe('No se ha podido guardar. Inténtalo de nuevo.')
  })
})
