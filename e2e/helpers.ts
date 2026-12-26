import { readFileSync } from 'node:fs'
import { expect, type Locator, type Page } from '@playwright/test'

export const PASSWORD = 'secreto-123'

// Mismo selector que SEARCH_SELECT_TRIGGER (src/components/SearchSelect.tsx); el E2E no importa código de la app.
const SEARCH_SELECT_TRIGGER = '[data-search-select-trigger]'

// Abre un selector con buscador, filtra por el nombre y elige la opción. `scope` acota el disparador (una fila del
// ticket); la hoja va en un portal, así que se busca en toda la página. El disparador es el que lleva el atributo
// `data-search-select-trigger` y cuya etiqueta (`<label for>`) es exactamente `label`.
export async function pickOption(scope: Page | Locator, label: string, option: string) {
  const page = 'page' in scope && typeof scope.page === 'function' ? scope.page() : (scope as Page)
  await scope.locator(SEARCH_SELECT_TRIGGER).and(scope.getByLabel(label, { exact: true })).click()
  const sheet = page.getByRole('dialog', { name: label, exact: true })
  // Las acciones fijadas se ven sin buscar, y al buscar un alimento se ocultan.
  if (!option.startsWith('Crear ')) await sheet.getByLabel('Buscar').fill(option)
  await sheet.getByRole('button', { name: option, exact: true }).click()
  await expect(sheet).toBeHidden()
}

// Ficha de un alimento nuevo: el nombre es un buscador y el resto de la ficha espera a «Crear «X» a mano». Si la
// búsqueda acaba sin resultados la ficha se abre sola y el botón ya no está.
export async function openManualFood(page: Page, name: string) {
  await page.getByLabel('Nombre', { exact: true }).fill(name)
  await page
    .getByRole('button', { name: `Crear «${name}» a mano` })
    .click({ timeout: 3_000 })
    .catch(() => {})
  await expect(page.getByLabel('Kcal')).toBeVisible()
}

export async function signUp(page: Page, email: string) {
  await page.goto('/crear-cuenta')
  await page.getByLabel('Email').fill(email)
  await page.getByLabel('Contraseña', { exact: true }).fill(PASSWORD)
  await page.getByRole('button', { name: 'Crear cuenta' }).click()
  await expect(page.getByRole('heading', { name: 'Tu casa' })).toBeVisible()
}

export async function createHousehold(page: Page, houseName: string, memberName: string) {
  await page.getByRole('button', { name: /Monto la casa/ }).click()
  await page.getByLabel('Nombre de la casa').fill(houseName)
  await page.getByLabel('Tu nombre').fill(memberName)
  await page.getByRole('button', { name: 'Crear mi casa' }).click()
  await expect(page.getByRole('link', { name: 'Hoy', exact: true })).toHaveAttribute('aria-current', 'page')
}

const DIET_JSON = readFileSync('src/test/fixtures/dieta-ejemplo.json', 'utf-8')

// Lunes de la semana actual (fecha local) como YYYY-MM-DD.
export function currentMonday(): string {
  const date = new Date()
  date.setDate(date.getDate() - ((date.getDay() + 6) % 7))
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${date.getFullYear()}-${month}-${day}`
}

// En la revisión, cambia un alimento nuevo (creado por la importación) por uno que ya existe.
export async function swapNewFood(page: Page, name: string, target: string) {
  await page.getByRole('button', { name: new RegExp(`^${name}`) }).click()
  await pickOption(page, 'Usar uno que ya tengo', target)
  await page.getByRole('button', { name: `Usar ${target}` }).click()
  await expect(page.getByText(/Usan otro alimento/)).toBeVisible()
}

// Importa la dieta de ejemplo (con su catálogo ya cargado) empezando en `startsOn`.
export async function importDietStartingToday(page: Page, startsOn: string) {
  await page.goto('/mas/dietas')
  await page.getByRole('link', { name: 'Importar dieta' }).first().click()
  await page.getByRole('button', { name: '¿Gemini no puede? Hazlo a mano' }).click()
  await page.getByLabel('JSON de la dieta').fill(DIET_JSON)
  await page.getByRole('button', { name: 'Revisar dieta' }).click()
  await expect(page.getByRole('heading', { name: 'Revisa la dieta' })).toBeVisible()
  await swapNewFood(page, 'Pollo troceado', 'Pechuga de pollo')
  await page.getByLabel('Empieza el').fill(startsOn)
  await page.getByRole('button', { name: 'Guardar y elegir las opciones' }).click()
  // Al guardar se pasa a «Elige tus opciones»; con todo marcado no hay nada que cambiar.
  await expect(page.getByRole('heading', { name: 'Elige tus opciones' })).toBeVisible()
  await page.getByRole('link', { name: 'Dieta de ejemplo' }).click()
  await expect(page.getByRole('heading', { name: 'Dieta de ejemplo' })).toBeVisible()
}

// Añade una medida desde «Progreso» (la lista de medidas ya no está en el perfil) y vuelve al perfil.
export async function addMeasurementFromProfile(page: Page, weight: string, bodyFat: string) {
  await page.getByRole('link', { name: 'Progreso', exact: true }).click()
  await page.getByRole('button', { name: 'Historial de medidas' }).click()
  await page.getByRole('button', { name: '+ Nueva medida' }).click()
  await page.getByLabel('Peso (kg)').fill(weight)
  await page.getByLabel('Grasa (%)').fill(bodyFat)
  await page.getByRole('button', { name: 'Guardar medida' }).click()
  await expect(page.getByRole('button', { name: '+ Nueva medida' })).toBeVisible()
  await page.goBack()
  await expect(page.getByRole('button', { name: /^Datos personales/ })).toBeVisible()
}

// Abre el formulario de un perfil nuevo (paso 1 del primer uso).
export async function startProfile(page: Page) {
  await page.getByRole('button', { name: 'Rellenar' }).click()
}

// Guarda el grupo abierto del perfil (#186).
export async function saveProfileGroup(page: Page) {
  await page.getByRole('button', { name: 'Guardar', exact: true }).click()
  await expect(page.getByText('Guardado', { exact: true })).toBeVisible()
}

// Un perfil nuevo nace en Recomendado; los recorridos que fijan cifras lo pasan a Manual antes de medir.
export async function createManualProfile(page: Page) {
  await page.getByRole('button', { name: 'Guardar perfil' }).click()
  await page.getByRole('button', { name: /^Objetivo/ }).click()
  await page.getByRole('button', { name: 'Manual' }).click()
  await saveProfileGroup(page)
}

// Un PNG válido de 1×1 px para subir como «foto» sin ficheros reales (nunca fotos de personas en el repositorio).
export const TEST_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==',
  'base64',
)
