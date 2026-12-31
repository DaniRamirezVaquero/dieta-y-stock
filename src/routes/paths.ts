import type { StorageLocation } from '@/lib/catalogLabels'
import { mondayOf } from '@/lib/dates'
import type { MealType } from '@/lib/dietLabels'
import type { ListScope } from '@/lib/shoppingRange'

export const ROUTES = {
  today: '/',
  pending: '/pendientes',
  resolveRange: '/pendientes/varios-dias',
  plan: '/plan',
  planWeek: '/plan/semana',
  printPlan: '/plan/imprimir',
  stock: '/stock',
  newStock: '/stock/nuevo',
  receipt: '/stock/ticket',
  reviewStock: '/stock/revisar',
  shopping: '/compra',
  storeShopping: '/compra/guardar',
  more: '/mas',
  notifications: '/mas/avisos',
  health: '/mas/salud',
  profile: '/mas/perfil/:userId',
  progress: '/mas/progreso',
  progressMeasure: '/mas/progreso/:metric',
  progressReview: '/mas/progreso/revision',
  progressPhotos: '/mas/progreso/fotos',
  progressBalance: '/mas/progreso/como-ha-ido',
  foods: '/mas/alimentos',
  newFood: '/mas/alimentos/nuevo',
  dishes: '/mas/platos',
  newDish: '/mas/platos/nuevo',
  ownOptions: '/mas/opciones-propias',
  newOwnOption: '/mas/opciones-propias/nueva',
  diets: '/mas/dietas',
  importDiet: '/mas/dietas/importar',
  cookingCard: '/ficha/:date/:meal',
  confirmMeal: '/comida/:date/:meal',
  extraMeal: '/comida-puntual',
  signIn: '/entrar',
  signUp: '/crear-cuenta',
  recoverPassword: '/recuperar',
  newPassword: '/recuperar/nueva',
  welcome: '/bienvenida',
  // Fase 59: la vista del nutricionista y el enlace con el que entra.
  reader: '/lector',
  readerInvite: '/invitacion/:token',
} as const

// La lista de la compra y «Dónde guardar» comparten la semana (?semana=) y el alcance (?alcance=) de la lista.
const listQuery = (monday: string, scope: ListScope) => `?semana=${monday}&alcance=${scope === 'week' ? 'semana' : 'dieta'}`
export const shoppingPath = (monday: string, scope: ListScope) => `${ROUTES.shopping}${listQuery(monday, scope)}`
export const storeShoppingPath = (monday: string, scope: ListScope) => `${ROUTES.storeShopping}${listQuery(monday, scope)}`
export const readerInvitePath = (token: string) => `/invitacion/${token}`
export const stockItemPath = (id: string) => `${ROUTES.stock}/${id}`
// Ficha de un alimento del stock; con `location`, «Stock» vuelve a ese sitio.
export const stockFoodPath = (foodId: string, location?: StorageLocation) =>
  `${ROUTES.stock}/alimento/${foodId}${location ? `?sitio=${location}` : ''}`
// «Añadir al stock»; con `foodId`, con ese alimento ya elegido.
export const newStockPath = (foodId?: string) => `${ROUTES.newStock}${foodId ? `?alimento=${foodId}` : ''}`
export const stockLocationPath = (location: StorageLocation) => `${ROUTES.stock}?sitio=${location}`
export const profilePath = (userId: string) => `/mas/perfil/${userId}`
export const exclusionsPath = (userId: string) => `/mas/perfil/${userId}/no-como`
// «Progreso» de una persona (sin ella, la de quien mira) y el detalle de una de sus medidas.
export const PERSON_PARAM = 'persona'
// Pestañas de «Progreso»: «Peso» (por defecto) y «Comida» (`?vista=comida`).
export const TAB_PARAM = 'vista'
export type ProgressView = 'peso' | 'comida'
export const progressPath = (userId?: string, view: ProgressView = 'peso') => {
  const query = [userId ? `${PERSON_PARAM}=${userId}` : null, view === 'comida' ? `${TAB_PARAM}=comida` : null].filter(Boolean).join('&')
  return `${ROUTES.progress}${query ? `?${query}` : ''}`
}
// Fase 43 D: el aviso de pesarse abre «Progreso» con `?pesar=1` (sincroniza Health Connect y, si no hay peso, abre «Apuntar peso de hoy»).
// Debe coincidir con la url del aviso `weigh` de `supabase/functions/_shared/notifications.ts`.
export const WEIGH_PARAM = 'pesar'
export const weighPath = (userId: string) => `${ROUTES.progress}?${PERSON_PARAM}=${userId}&${WEIGH_PARAM}=1`
export const measurePath = (metricId: string, userId: string) => `${ROUTES.progress}/${metricId}?${PERSON_PARAM}=${userId}`
// El asistente de revisión (Tanita → perímetros → fotos) y las fotos de la propia persona (con un día abierto si se da).
export const reviewPath = (userId?: string) => `${ROUTES.progressReview}${userId ? `?${PERSON_PARAM}=${userId}` : ''}`
export const progressBalancePath = (userId?: string) => `${ROUTES.progressBalance}${userId ? `?${PERSON_PARAM}=${userId}` : ''}`
export const DAY_PHOTO_PARAM = 'fecha'
export const photosPath = (options: { day?: string } = {}) => `${ROUTES.progressPhotos}${options.day ? `?${DAY_PHOTO_PARAM}=${options.day}` : ''}`
export const foodPath = (id: string) => `${ROUTES.foods}/${id}`
export const ownOptionPath = (id: string) => `${ROUTES.ownOptions}/${id}`
// La ficha de lectura del plato; editar va en su subruta.
export const dishPath = (id: string) => `${ROUTES.dishes}/${id}`
export const editDishPath = (id: string) => `${dishPath(id)}/editar`
export const dietPath = (id: string) => `${ROUTES.diets}/${id}`
export const dietChoicesPath = (id: string) => `${dietPath(id)}/opciones`
// «Plan» en una semana y, con `dishId`, la revisión de la tanda de ese plato.
export const planPath = (monday: string, dishId?: string) =>
  `${ROUTES.plan}?semana=${monday}${dishId ? `&tanda=${dishId}` : ''}`
// «Plan» con ese día a la vista y, con `meal`, esa comida.
export const planDayPath = (date: string, meal?: MealType | null) =>
  `${ROUTES.plan}?semana=${mondayOf(date)}&dia=${date}${meal ? `&comida=${meal}` : ''}`
// «Plan» con «Buscar en el plan» abierto y lo escrito.
export const planSearchPath = (monday: string, query = '') => `${ROUTES.plan}?semana=${monday}&buscar=${encodeURIComponent(query)}`
// Herramientas de la semana (ausencias, reglas, rotación de la dieta, copiar), con una abierta si se indica.
export type WeekTool = 'fuera' | 'reglas' | 'rotacion' | 'copiar'
export const OPEN_PARAM = 'abrir'
export const planWeekPath = (monday: string, open?: WeekTool) =>
  `${ROUTES.planWeek}?semana=${monday}${open ? `&${OPEN_PARAM}=${open}` : ''}`
// «Para la nevera»: la hoja imprimible de una semana.
export const printPlanPath = (monday: string) => `${ROUTES.printPlan}?semana=${monday}`
// «Hoy» y «Pendientes» enseñan lo de quien mira («Mi día», sin parámetro) o lo de la casa (?vista=casa).
export type DayScope = 'mine' | 'house'
export const VIEW_PARAM = 'vista'
const HOUSE_VIEW = 'casa'
const MINE_VIEW = 'mia'
export const scopeFrom = (params: URLSearchParams): DayScope => (params.get(VIEW_PARAM) === HOUSE_VIEW ? 'house' : 'mine')
// Pone o quita la vista en unos parámetros.
export function withScope(params: URLSearchParams, scope: DayScope): URLSearchParams {
  const next = new URLSearchParams(params)
  if (scope === 'house') next.set(VIEW_PARAM, HOUSE_VIEW)
  else next.delete(VIEW_PARAM)
  return next
}
const withQuery = (path: string, params: URLSearchParams) => {
  const query = params.toString()
  return query ? `${path}?${query}` : path
}
export const pendingPath = (scope: DayScope = 'mine') => withQuery(ROUTES.pending, withScope(new URLSearchParams(), scope))
export const cookingCardPath = (date: string, meal: MealType, scope: DayScope = 'mine') =>
  withQuery(`/ficha/${date}/${meal}`, withScope(new URLSearchParams(), scope))

// ?para=: de quién se pregunta al confirmar («yo» o el id de una persona); sin él, de todos los que faltan.
export const FOR_PARAM = 'para'
export const FOR_ME = 'yo'
// ?editar=1: editar lo ya confirmado de esa persona, en vez de confirmar.
export const EDIT_PARAM = 'editar'
// ?batido=1: al editar, el batido que se quedó sin marcar entra ya contado («Lo he tomado»).
export const SHAKE_PARAM = 'batido'
// «Ya lo saqué» de la notificación de descongelar: el día que hay que pasar a la nevera.
export const THAWED_PARAM = 'sacado'
// `como=plan`: en un día sin plan, la salida discreta «al final comí lo del plan» (mejora 104).
type ConfirmOptions = { mode?: 'fuera' | 'otra' | 'plan'; person?: string; edit?: boolean; shake?: boolean }
export function confirmMealPath(date: string, meal: MealType, options: ConfirmOptions = {}): string {
  const params = new URLSearchParams()
  if (options.mode) params.set('como', options.mode)
  if (options.person) params.set(FOR_PARAM, options.person)
  if (options.edit) params.set(EDIT_PARAM, '1')
  if (options.shake) params.set(SHAKE_PARAM, '1')
  return withQuery(`/comida/${date}/${meal}`, params)
}

export const RANGE_FROM_PARAM = 'desde'
export const RANGE_TO_PARAM = 'hasta'
// ?quien=yo: «Resolver varios días» empieza solo con quien mira.
export const RANGE_WHO_PARAM = 'quien'
// «Resolver varios días», con el rango ya puesto si se da (un solo día: from = to). Desde «Mi día» solo va quien mira.
export function resolveRangePath(scope: DayScope, range?: { from: string; to: string }): string {
  const params = new URLSearchParams()
  if (range) {
    params.set(RANGE_FROM_PARAM, range.from)
    params.set(RANGE_TO_PARAM, range.to)
  }
  if (scope === 'mine') params.set(RANGE_WHO_PARAM, FOR_ME)
  return withQuery(ROUTES.resolveRange, withScope(params, scope))
}
// «Hoy» (sin parámetro) o un día concreto; el parámetro es el mismo que lee TodayPage.
export const DAY_PARAM = 'dia'
export const MEAL_PARAM = 'comida'
// Con `meal`, «Hoy» se abre desplazado a esa comida.
export function todayPath(date: string, today: string, meal?: MealType, scope: DayScope = 'mine'): string {
  const params = new URLSearchParams()
  if (date !== today) params.set(DAY_PARAM, date)
  if (meal) params.set(MEAL_PARAM, meal)
  return withQuery(ROUTES.today, withScope(params, scope))
}

// «Hoy» de hoy, en esa comida y diciendo siempre la vista: sin ella mandaría la última elegida en el móvil.
export function todayMealPath(meal: MealType, scope: DayScope): string {
  return `${ROUTES.today}?${MEAL_PARAM}=${meal}&${VIEW_PARAM}=${scope === 'house' ? HOUSE_VIEW : MINE_VIEW}`
}

// «Añadir comida» (fase 48): el formulario de la comida puntual. `?fecha=` el día (sin él, hoy), `?editar=<id>` la que
// se edita y `?vista=casa` la vista de «Hoy» a la que se vuelve.
export const EXTRA_DATE_PARAM = 'fecha'
export const EXTRA_EDIT_PARAM = 'editar'
type ExtraOptions = { date?: string; edit?: string; scope?: DayScope }
export function extraMealPath(options: ExtraOptions = {}): string {
  const params = new URLSearchParams()
  if (options.date) params.set(EXTRA_DATE_PARAM, options.date)
  if (options.edit) params.set(EXTRA_EDIT_PARAM, options.edit)
  return withQuery(ROUTES.extraMeal, withScope(params, options.scope ?? 'mine'))
}

// «Más» con Ajustes abierto en el margen de compra.
export const MARGIN_HASH = '#margen'
