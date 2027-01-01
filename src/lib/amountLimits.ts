// Topes de lo que acepta confirm_meal: gramos de un alimento y raciones enteras de un plato preparado.
export const MAX_GRAMS = 100000
// Lo que se admite al confirmar (issue 301): de un alimento de una persona y de uno de la olla o la tanda. El servidor
// sigue admitiendo MAX_GRAMS; estos topes cazan los errores de tecleo. A partir de WARN_GRAMS por persona se avisa.
export const PERSON_MAX_GRAMS = 5000
export const SHARED_MAX_GRAMS = 20000
export const WARN_GRAMS = 1500
export const MAX_SERVINGS = 100
// Lo más que pesa una unidad casera de un alimento.
export const UNIT_GRAMS_MAX = 5000
