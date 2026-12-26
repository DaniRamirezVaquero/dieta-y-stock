import { readFileSync } from 'node:fs'
import { expect, test, type Page } from '@playwright/test'
import { addMeasurementFromProfile, createHousehold, signUp, createManualProfile, startProfile } from './helpers.js'

const DIET_JSON = readFileSync('src/test/fixtures/dieta-hoy.json', 'utf-8')
// Si se define, el test deja capturas a 390 px en claro y en oscuro de las pantallas de «Resolver varios días».
const SHOTS_DIR = process.env.SHOTS_DIR
const SHOT_SIZE = { width: 390, height: 844 }
const MEALS_PER_DAY = 4 // la dieta de hoy: desayuno, almuerzo, merienda y cena
const DIET_STARTED_DAYS_AGO = 20

function isoDaysAgo(days: number): string {
  const date = new Date()
  date.setDate(date.getDate() - days)
  const month = String(date.getMonth() + 1).padStart(2, '0')
  return `${date.getFullYear()}-${month}-${String(date.getDate()).padStart(2, '0')}`
}

async function fillProfile(page: Page) {
  await startProfile(page)
  await page.getByRole('button', { name: 'Hombre' }).click()
  await page.getByRole('button', { name: 'Perder grasa' }).click()
  await page.getByLabel('Nacimiento').fill('1990-05-10')
  await page.getByLabel('Altura (cm)').fill('178')
  await createManualProfile(page)
  await addMeasurementFromProfile(page, '83', '22')
}

async function shoot(page: Page, name: string, url: string, ready: () => Promise<void>, before?: () => Promise<void>) {
  await page.setViewportSize(SHOT_SIZE)
  for (const scheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme: scheme })
    await page.goto(url)
    await ready()
    if (before) await before()
    await page.screenshot({ path: `${SHOTS_DIR}/${name}-${scheme}.png`, fullPage: true })
  }
}

// Las comidas de un día que no es hoy vienen plegadas: se despliegan para leer cómo quedó cada una.
async function expandMeals(page: Page) {
  // Recién confirmada, la tarjeta está un instante bajo la tapa antes de recogerse.
  await expect(page.locator('[data-confirm-lid]')).toHaveCount(0)
  // «Cambiar …» y el aviso de proteína también llevan aria-expanded: solo las cabeceras de comida.
  const toggles = page.locator('article button[aria-expanded="false"]:not([aria-haspopup])').filter({ hasNotText: /^Cambiar|Cómo solucionarlo/ })
  await expect(toggles.first()).toBeVisible()
  for (let index = 0; index < MEALS_PER_DAY; index += 1) await toggles.first().click()
}

// Captura la pantalla tal como está, en claro y en oscuro (solo con SHOTS_DIR).
async function snap(page: Page, testInfo: { project: { name: string } }, name: string) {
  if (!SHOTS_DIR || testInfo.project.name !== 'mobile-chrome') return
  await page.setViewportSize(SHOT_SIZE)
  for (const scheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme: scheme })
    await page.screenshot({ path: `${SHOTS_DIR}/${name}-${scheme}.png`, fullPage: true })
  }
}

const rangeUrl = (from: string, to: string) => `/pendientes/varios-dias?desde=${from}&hasta=${to}`

test('resolver varios días: un rango atrás cierra las comidas sin stock, se salta lo confirmado y hacia delante se marca fuera', async ({ page }, testInfo) => {
  const stamp = `${testInfo.project.name}-${Date.now()}`
  await signUp(page, `rango+${stamp}@test.local`)
  await createHousehold(page, 'Casa de Daniel', 'Daniel')

  await page.getByRole('link', { name: 'Más', exact: true }).click()
  await page.getByRole('link', { name: 'Alimentos' }).click()
  await page.getByRole('button', { name: 'Cargar alimentos y platos' }).click()
  await expect(page.getByText('Pechuga de pollo')).toBeVisible()

  await page.goto('/mas')
  await page.getByRole('link', { name: 'Perfil de Daniel' }).click()
  await fillProfile(page)

  await page.goto('/mas/dietas/importar')
  await page.getByRole('button', { name: '¿Gemini no puede? Hazlo a mano' }).click()
  await page.getByLabel('JSON de la dieta').fill(DIET_JSON)
  await page.getByRole('button', { name: 'Revisar dieta' }).click()
  await expect(page.getByRole('heading', { name: 'Revisa la dieta' })).toBeVisible()
  await page.getByLabel('Empieza el').fill(isoDaysAgo(DIET_STARTED_DAYS_AGO))
  await page.getByRole('button', { name: 'Guardar y elegir las opciones' }).click()
  await expect(page.getByRole('heading', { name: 'Elige tus opciones' })).toBeVisible()

  const from = isoDaysAgo(10)
  const middle = isoDaysAgo(9)
  const to = isoDaysAgo(8)

  // Capturas antes de resolver: la tarjeta de Pendientes, el botón de día completo y el formulario.
  if (SHOTS_DIR && testInfo.project.name === 'mobile-chrome') {
    await shoot(page, 'pendientes-tarjeta', '/pendientes', async () => {
      await expect(page.getByText('¿Varios días sin apuntar?')).toBeVisible()
    })
    await shoot(page, 'hoy-dia-entero', `/?dia=${isoDaysAgo(2)}`, async () => {
      await expect(page.getByRole('link', { name: 'Resolver las comidas pendientes del día' })).toBeVisible()
    })
    await shoot(page, 'resolver-varios-dias', rangeUrl(from, to), async () => {
      await expect(page.getByText(new RegExp(`^${3 * MEALS_PER_DAY} comidas del .* [(]3 días[)]$`))).toBeVisible()
    })
    await shoot(
      page,
      'plan-fuera-varios-dias',
      '/plan/semana?abrir=fuera',
      async () => {
        await expect(page.getByRole('button', { name: 'Fuera varios días' })).toBeVisible()
        await expect(page.getByLabel('Hasta')).toBeVisible()
      },
    )
  }

  // Del botón de día completo de «Hoy» al formulario con ese día
  await page.goto(`/?dia=${isoDaysAgo(2)}`)
  await page.getByRole('link', { name: 'Resolver las comidas pendientes del día' }).click()
  await expect(page.getByRole('heading', { name: /^Apuntar el / })).toBeVisible()
  await expect(page.getByLabel('Desde')).toHaveValue(isoDaysAgo(2))
  await expect(page.getByLabel('Hasta')).toHaveValue(isoDaysAgo(2))
  await expect(page.getByText(new RegExp(`^${MEALS_PER_DAY} comidas del `))).toBeVisible()

  // Rango de hace 10 a hace 8 días (pasado el plazo de 7 de confirmar una a una)
  await page.goto(rangeUrl(from, to))
  await expect(page.getByText(new RegExp(`^${3 * MEALS_PER_DAY} comidas del .* [(]3 días[)]$`))).toBeVisible()
  await page.getByRole('button', { name: `Marcar ${3 * MEALS_PER_DAY} comidas como fuera` }).click()
  await expect(page).toHaveURL(/\/pendientes$/)
  await expect(page.getByRole('status').filter({ hasText: `${3 * MEALS_PER_DAY} comidas marcadas como fuera.` })).toBeVisible()
  await snap(page, testInfo, 'pendientes-aviso')

  // Cada comida de esos días queda como «fuera (normal)»
  await page.goto(`/?dia=${middle}`)
  await expandMeals(page)
  await expect(page.getByText('fuera (normal)', { exact: true })).toHaveCount(MEALS_PER_DAY)

  // Repetir el rango: no queda nada por marcar y todas estaban confirmadas
  await page.goto(rangeUrl(from, to))
  await expect(page.getByText(`0 comidas · ${3 * MEALS_PER_DAY} ya estaban confirmadas`)).toBeVisible()
  await expect(page.getByRole('button', { name: 'Marcar comidas' })).toBeDisabled()

  // «Sin registrar» en otro día: cierra las comidas sin contar sus kcal
  const other = isoDaysAgo(15)
  await page.goto(rangeUrl(other, other))
  await page.getByRole('button', { name: 'Sin registrar', exact: true }).click()
  await page.getByRole('button', { name: `Marcar ${MEALS_PER_DAY} comidas como sin registrar` }).click()
  await expect(page.getByRole('status').filter({ hasText: `${MEALS_PER_DAY} comidas marcadas como sin registrar.` })).toBeVisible()
  await page.goto(`/?dia=${other}`)
  await expect(page.getByText(`${MEALS_PER_DAY} comidas sin registrar no cuentan`)).toBeVisible()
  await snap(page, testInfo, 'hoy-sin-registrar')
  await expandMeals(page)
  await expect(page.getByText(/^sin registrar$/i)).toHaveCount(MEALS_PER_DAY)

  // Hacia delante: «Fuera varios días» en Plan
  await page.goto('/plan/semana?abrir=fuera')
  await expect(page.getByLabel('Hasta')).toBeVisible()
  // Lunes a miércoles de la semana que viene, con la fecha del navegador: el aviso cuenta los días de la semana que se
  // mira, así que un rango que cruce de semana (domingo) enseñaría menos.
  const [mondayIso, forwardIso] = await page.evaluate(() => {
    const day = new Date()
    day.setDate(day.getDate() + 8 - (day.getDay() || 7))
    const iso = (date: Date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
    const monday = iso(day)
    day.setDate(day.getDate() + 2)
    return [monday, iso(day)]
  })
  await page.getByLabel('Desde').fill(mondayIso)
  await page.getByLabel('Hasta').fill(forwardIso)
  await page.getByRole('button', { name: 'Marcar fuera' }).click()
  // Vuelve al plan, al primer día marcado, con quién falta y «Deshacer».
  await expect(page).toHaveURL(/\/plan\?semana=/)
  await expect(page.getByRole('status').filter({ hasText: /^Daniel, fuera del .* al .*\.$/ })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Quitar los 3 días: Daniel' })).toBeVisible()

  // Ese día es un «día sin plan» en Hoy (mejora 104): tarjetas vacías, sin plato ni confirmar lo planificado.
  await page.goto(`/?dia=${forwardIso}`)
  await expect(page.getByText('Día sin plan', { exact: true })).toBeVisible()
  await expect(page.getByText('Sin plan', { exact: true })).toHaveCount(MEALS_PER_DAY)
  await expect(page.getByRole('link', { name: 'He comido esto' })).toHaveCount(0)
})
