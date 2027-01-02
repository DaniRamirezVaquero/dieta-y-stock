type ErrorLike = { message?: string; code?: string } | null

export const SAVE_FAILED = 'No se ha podido guardar. Inténtalo de nuevo.'
export const DELETE_FAILED = 'No se ha podido borrar. Inténtalo de nuevo.'
export const LOAD_FAILED = 'No se han podido cargar. Inténtalo de nuevo.'
export const RECEIPT_ALREADY_IMPORTED = 'Este ticket ya está en el stock.'
export const EAN_NOT_FOUND = 'Mercadona no da el código de barras de este producto.'
export const MERCADONA_UNAVAILABLE = 'No hemos podido consultar Mercadona. Vuelve a intentarlo.'
// Otro móvil confirmó primero (a esa persona o la olla): la confirmación vuelve a cargar la comida.
// Lo que se iba a editar ya no existe (otro móvil lo deshizo entre medias): la pantalla recarga.
export const NOT_FOUND = 'Ya no existe. Vuelve a la lista y recarga.'
export const ALREADY_CONFIRMED = 'Ya estaba confirmada desde otro móvil. Revisa lo que falta y vuelve a confirmar.'

// Cada clave se busca en el código y en el texto del error: las RPC lanzan claves cortas y
// Postgres cita el nombre del constraint en las violaciones de unicidad y de FK.
const KNOWN_ERRORS: ReadonlyArray<readonly [string, string]> = [
  ['not_member', 'No perteneces a esta casa. Vuelve a entrar en la app.'],
  // Antes que not_found: la clave se busca por contenido y «ean_not_found» también la contiene.
  ['ean_not_found', EAN_NOT_FOUND],
  // Antes que not_found: la clave se busca por contenido y «product_not_found» la contiene.
  ['product_not_found', 'Ese producto de Mercadona ya no está en la copia. Busca otro.'],
  ['not_found', NOT_FOUND],
  ['name_taken', 'Ya tienes un alimento con ese nombre. Búscalo en Alimentos o ponle otro nombre.'],
  ['invalid_item', 'Revisa el nombre, la unidad y la cantidad e inténtalo de nuevo.'],
  ['portion_unit_missing', 'La unidad de ración tiene que ser una de las unidades caseras del alimento.'],
  ['open_unit_missing', 'La unidad suelta tiene que ser una de las unidades caseras del alimento.'],
  ['purchase_unit_missing', 'El formato de compra tiene que ser una de las unidades caseras del alimento.'],
  ['invalid_stock', 'Esa cantidad no vale. Revisa los datos e inténtalo de nuevo.'],
  ['invalid_presence', 'No se ha podido marcar. Recarga e inténtalo de nuevo.'],
  ['receipt_already_imported', RECEIPT_ALREADY_IMPORTED],
  ['mercadona_unavailable', MERCADONA_UNAVAILABLE],
  ['invalid_receipt', 'Hay líneas del ticket que no encajan. Revísalas e inténtalo de nuevo.'],
  ['stock_changed', 'Esa compra ya se ha tocado en el stock: ajústala desde Stock.'],
  ['invalid_confirmation', 'No se ha podido confirmar. Recarga e inténtalo de nuevo.'],
  ['invalid_range', 'No se ha podido marcar ese rango. Revisa las fechas e inténtalo de nuevo.'],
  ['already_confirmed', ALREADY_CONFIRMED],
  ['out_of_range', 'Ese día ya ha pasado. Recarga el plan.'],
  ['confirmation_changed', 'Algo de lo que salió o se guardó ya ha cambiado en el stock: corrígelo desde Stock.'],
  ['foods_household_name_key', 'Ya tienes un alimento con ese nombre.'],
  ['dishes_household_name_key', 'Ya tienes un plato con ese nombre.'],
  ['foods_macros_le_100', 'Proteína, hidratos y grasa no pueden pasar de 100 g.'],
  ['food_units_food_name_key', 'Hay dos unidades con el mismo nombre.'],
  ['food_in_dish', 'Algún plato ya lleva ese alimento. Cámbialo a mano en ese plato y vuelve a intentarlo.'],
  ['invalid_proportion', 'Un plato de proporción fija lleva una sola principal y los gramos de la receta.'],
  ['dish_ingredients_dish_food_key', 'Ese alimento está dos veces en el plato.'],
  ['invalid_shares', 'Los porcentajes de las principales tienen que sumar 100.'],
  ['food_exclusions_substitute_fkey', 'Alguien de la casa lo toma en lugar de otra cosa. Cámbialo en lo que no come antes de borrarlo.'],
  ['extra_meal_items_food_fkey', 'Está en alguna comida puntual. Quítalo de ella antes de borrarlo.'],
  ['dish_ingredients_food_fkey', 'Lo usa algún plato. Quítalo del plato antes de borrarlo.'],
  ['dish_ingredients_unit_fkey', 'Esa unidad la usa algún plato. Cámbiala allí antes de quitarla.'],
  ['diets_household_start_key', 'Ya tienes una dieta que empieza ese día. Elige otro día o borra la otra.'],
  ['invalid_diet', 'La dieta tiene comidas que no encajan con sus semanas. Revisa el JSON.'],
  ['diet_option_items_dish_fkey', 'Lo usa alguna dieta u opción propia. Quítalo de ahí antes de borrarlo.'],
  ['diet_option_items_food_fkey', 'Lo usa alguna dieta u opción propia. Quítalo de ahí antes de borrarlo.'],
  ['diet_option_items_unit_fkey', 'Esa unidad la usa alguna dieta u opción propia. Cámbiala allí antes de quitarla.'],
  ['invalid_selection', 'Cada comida necesita al menos una opción, y cada «o», una elegida. Revisa y vuelve a guardar.'],
  ['diets_breakfast_milk_fkey', 'Es la leche del café de alguna dieta. Cámbiala en «Elige tus opciones» antes de borrarla.'],
  ['diets_breakfast_coffee_fkey', 'Es el café de alguna dieta. Cámbialo en «Elige tus opciones» antes de borrarlo.'],
  ['invalid_option', 'Esa opción no encaja con la dieta. Revisa lo que lleva e inténtalo de nuevo.'],
  ['duplicate_own_option', 'Ya tienes una opción propia con ese nombre en esa comida. Úsala o cámbiale el nombre.'],
  ['own_option_items_dish_fkey', 'Lo usa alguna opción propia. Quítalo de esa opción antes de borrarlo.'],
  ['own_option_items_food_fkey', 'Lo usa alguna opción propia. Quítalo de esa opción antes de borrarlo.'],
  ['own_option_items_unit_fkey', 'Esa unidad la usa alguna opción propia. Cámbiala allí antes de quitarla.'],
  ['last_option', 'Es la única opción de alguna comida de la dieta. Añade otra antes de borrarla.'],
  ['invalid_copy', 'No se ha podido copiar. Revisa el día e inténtalo de nuevo.'],
  ['invalid_week', 'Esa semana no vale para esta dieta. Recarga el plan e inténtalo de nuevo.'],
  ['invalid_choice', 'No se ha podido guardar el plan. Recarga e inténtalo de nuevo.'],
  ['invalid_batch', 'Esa tanda no encaja: necesita al menos dos comidas y cocinarse antes de la primera.'],
  ['cooking_batch_meals_pkey', 'Alguna de esas comidas ya está en otra tanda.'],
  ['plan_away_member_fkey', 'Esa persona ya no está en la casa.'],
  ['plan_away_rules_member_fkey', 'Esa persona ya no está en la casa.'],
  ['plan_away_rules_weekdays_check', 'Elige al menos un día.'],
  ['plan_away_rules_dates_check', '«Hasta» no puede ser antes de «Desde».'],
  ['invalid_away', 'No se ha podido cambiar. Recarga el plan e inténtalo de nuevo.'],
  ['plan_choices_option_fkey', 'Esa opción ya no existe. Recarga el plan.'],
  ['cooking_batches_dish_fkey', 'Lo usa alguna tanda del plan. Deshaz la tanda antes.'],
]

export const IMPORT_STALE = 'Algo de la dieta ya no existe en tu catálogo. Vuelve a pegar el JSON y revisa.'

// Al importar, una FK rota significa que el catálogo cambió (o que la revisión dejó una referencia colgando),
// no que algo esté en uso: los textos de borrado no valen aquí.
export function importErrorMessage(error: ErrorLike): string {
  if (error?.code === '23503' || error?.message?.includes('_fkey')) return IMPORT_STALE
  return catalogErrorMessage(error)
}

// fallback: el mensaje de la acción que ha fallado (guardar, borrar, cargar).
export function catalogErrorMessage(error: ErrorLike, fallback = SAVE_FAILED): string {
  if (!error) return fallback
  const known = KNOWN_ERRORS.find(([key]) => error.code === key || error.message?.includes(key))
  return known ? known[1] : fallback
}
