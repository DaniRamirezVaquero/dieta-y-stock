import { readFileSync } from 'node:fs'
import { expect, test, type Page } from '@playwright/test'
import { addMeasurementFromProfile, createHousehold, signUp, pickOption, createManualProfile, startProfile } from './helpers.js'

const DIET_JSON = readFileSync('src/test/fixtures/dieta-hoy.json', 'utf-8')
// La misma dieta con la cena libre (el fixture lo usan otros specs).
const FREE_DINNER_JSON = JSON.stringify(
  JSON.parse(DIET_JSON),
  (_key, value) =>
    value && typeof value === 'object' && value.comida === 'cena' ? { ...value, libre: true, opciones: [] } : value,
)
// Si se define, el test deja capturas de la pantalla de confirmar y de «Hoy» confirmada a 390 px (claro y oscuro).
const SHOTS_DIR = process.env.SHOTS_DIR
const WEEK_DAYS = 7
const SHOT_SIZE = { width: 390, height: 844 }

function isoDaysAgo(days: number): string {
  const date = new Date()
  date.setDate(date.getDate() - days)
  const month = String(date.getMonth() + 1).padStart(2, '0')
  return `${date.getFullYear()}-${month}-${String(date.getDate()).padStart(2, '0')}`
}

const mealCard = (page: Page, dish: string) =>
  // Por texto, no por título: con platos distintos el plato va en la fila de cada persona, no en el h2.
  page.locator('article').filter({ hasText: dish })

// Las comidas de «Hoy» arrancan plegadas (salvo la actual): se despliega la del plato antes de usarla.
async function expand(page: Page, dish: string) {
  await expect(mealCard(page, dish)).toBeVisible()
  // Recién confirmada, la tarjeta sigue abierta un momento y luego se recoge sola: hay que dejar que acabe, o se
  // llevaría por delante lo que se esté tocando dentro. La tapa no vale como señal: tarda un poco en salir.
  await expect(page.locator('[data-celebrating]')).toHaveCount(0)
  // El botón de la cabecera cubre hora y título sin contener texto; el «⋯» y «Cambiar …» también llevan aria-expanded.
  const toggle = mealCard(page, dish).locator('button[aria-expanded="false"]:not([aria-haspopup])').filter({ hasNotText: /^Cambiar/ })
  if ((await toggle.count()) > 0) await toggle.click()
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

async function shoot(page: Page, name: string, url: string, ready: () => Promise<void>) {
  await page.setViewportSize(SHOT_SIZE)
  for (const scheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme: scheme })
    await page.goto(url)
    await ready()
    await page.screenshot({ path: `${SHOTS_DIR}/consumo-${name}-${scheme}.png`, fullPage: true })
  }
}

// Casa nueva con el catálogo inicial, el perfil de Daniel y la dieta de «Hoy» empezada hace una semana.
async function setupHouse(page: Page, email: string, dietJson = DIET_JSON) {
  await signUp(page, email)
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
  await page.getByLabel('JSON de la dieta').fill(dietJson)
  await page.getByRole('button', { name: 'Revisar dieta' }).click()
  await expect(page.getByRole('heading', { name: 'Revisa la dieta' })).toBeVisible()
  await page.getByLabel('Empieza el').fill(isoDaysAgo(WEEK_DAYS))
  await page.getByRole('button', { name: 'Guardar y elegir las opciones' }).click()
  await expect(page.getByRole('heading', { name: 'Elige tus opciones' })).toBeVisible()
}

async function addOpenedChicken(page: Page, grams: number, place: 'Nevera' | 'Congelador') {
  await page.goto('/stock/nuevo')
  await pickOption(page, 'Alimento', 'Pechuga de pollo')
  await page.getByLabel('Cantidad').fill(String(grams))
  await page.getByRole('button', { name: place, exact: true }).click()
  await page.getByRole('checkbox', { name: 'Ya está abierto' }).check()
  await page.getByRole('button', { name: 'Añadir', exact: true }).click()
  await expect(page).toHaveURL(/\/stock\?sitio=/)
}

test('restos: la pregunta al confirmar y «¿Se acabó?» en el aviso del abierto', async ({ page }, testInfo) => {
  const today = isoDaysAgo(0)
  await page.clock.setFixedTime(new Date(`${today}T22:00:00`))
  await setupHouse(page, `culillos+${testInfo.project.name}-${Date.now()}@test.local`)
  const confirmUrl = `/comida/${today}/lunch`
  // La principal se edita en el panel de la persona; «Sale del stock» enseña lo que sale.
  const field = page.getByRole('textbox', { name: 'Pechuga de pollo' })
  const stockCard = page.getByRole('group', { name: 'Sale del stock' })

  // Un abierto un 20 % mayor que lo que pide el almuerzo (sobra como mucho ¼ de lo que sale), y otro de 20 g en el congelador (el último en gastarse).
  await page.goto(confirmUrl)
  const planned = Number((await field.inputValue()).replace(',', '.'))
  const pack = Math.round(planned * 1.2)
  await addOpenedChicken(page, pack, 'Nevera')
  await addOpenedChicken(page, 20, 'Congelador')

  await page.goto(confirmUrl)
  await expect(page.getByText(/quedarían [\d,]+\sg/)).toBeVisible()
  const shots = SHOTS_DIR && testInfo.project.name === 'mobile-chrome'
  const offered = async () => {
    await expect(page.getByRole('button', { name: /^Ya no queda/ })).toBeVisible()
  }
  if (shots) {
    await shoot(page, 'culillo', confirmUrl, offered)
    await page.emulateMedia({ colorScheme: 'light' })
    await page.goto(confirmUrl)
  }
  await page.getByRole('button', { name: /^Ya no queda/ }).click()
  await expect(page.getByText(/Ya no queda\. Se quitan los [\d,]+\sg/)).toBeVisible()
  await stockCard.getByRole('button', { name: /^Ver todo lo que sale/ }).click()
  await expect(stockCard.getByText(String(pack), { exact: true })).toBeVisible()
  await expect(field).toHaveValue(String(planned))
  if (shots) {
    for (const scheme of ['light', 'dark'] as const) {
      await page.emulateMedia({ colorScheme: scheme })
      await page.screenshot({ path: `${SHOTS_DIR}/consumo-culillo-usado-${scheme}.png`, fullPage: true })
    }
  }
  await page.getByRole('button', { name: 'Confirmar' }).click()

  // Comida «tal cual»: usar el culillo no la marca como ajustada.
  const lunch = mealCard(page, 'Lentejas con verduras y pollo')
  await expand(page, 'Lentejas con verduras y pollo')
  await expect(lunch.getByText('Confirmada', { exact: true })).toBeVisible()

  // Del envase usado no queda nada; el de 20 g pregunta si se acabó.
  const ask = lunch.getByRole('button', { name: '¿Se acabó?' })
  await expect(ask).toHaveCount(1)
  await expect(lunch.getByText(/quedan 20\sg/)).toBeVisible()
  if (shots) {
    await shoot(page, 'hoy-se-acabo', '/', async () => {
      await expand(page, 'Lentejas con verduras y pollo')
      await expect(ask).toBeVisible()
    })
    await page.emulateMedia({ colorScheme: 'light' })
  }
  // Un envase gastado no revive: primero pregunta.
  await ask.click()
  await page.getByRole('button', { name: 'Sí, se acabó' }).click()
  await expect(page.getByText('Pechuga de pollo: envase dado por acabado.')).toBeVisible()
  await expect(ask).toHaveCount(0)
  if (shots) await page.screenshot({ path: `${SHOTS_DIR}/consumo-hoy-acabado.png` })

  await page.goto('/stock?sitio=freezer')
  await expect(page.getByText('No hay nada en el congelador.')).toBeVisible()
})

test('consumo: confirmar una comida baja el stock, se deshace y una comida fuera de casa no lo toca', async ({ page }, testInfo) => {
  const today = isoDaysAgo(0)
  // Todas las comidas de hoy están «en hora» a las 22:00. Antes del primer goto.
  await page.clock.setFixedTime(new Date(`${today}T22:00:00`))

  await setupHouse(page, `consumo+${testInfo.project.name}-${Date.now()}@test.local`)

  // 500 g de pechuga de pollo cerrada en la nevera
  await page.goto('/stock/nuevo')
  await pickOption(page, 'Alimento', 'Pechuga de pollo')
  await page.getByLabel('Cantidad').fill('500')
  await page.getByRole('button', { name: 'Añadir', exact: true }).click()
  await expect(page).toHaveURL(/\/stock\?sitio=fridge/)

  // Confirmar el almuerzo desde «Hoy»: dos toques
  await page.goto('/')
  const lunch = mealCard(page, 'Lentejas con verduras y pollo')
  await expand(page, 'Lentejas con verduras y pollo')
  await lunch.getByRole('link', { name: /^H(e|emos) comido esto$/ }).click()
  await expect(page.getByRole('heading', { name: 'Lentejas con verduras y pollo', level: 1 })).toBeVisible()
  await expect(page.getByText('del abierto')).toHaveCount(0)
  await expect(page.getByRole('textbox', { name: 'Pechuga de pollo' })).toBeVisible()
  if (SHOTS_DIR && testInfo.project.name === 'mobile-chrome') {
    await shoot(page, 'confirmar', `/comida/${today}/lunch`, async () => {
      await expect(page.getByRole('textbox', { name: 'Pechuga de pollo' })).toBeVisible()
    })
    await page.setViewportSize({ width: 412, height: 915 })
    await page.emulateMedia({ colorScheme: 'light' })
    await page.goto(`/comida/${today}/lunch`)
  }
  await page.getByRole('button', { name: 'Confirmar' }).click()
  // Con todos «comió esto» la tarjeta solo dice «Confirmada».
  await expand(page, 'Lentejas con verduras y pollo')
  await expect(lunch.getByText('Confirmada', { exact: true })).toBeVisible()
  await expect(lunch.getByRole('link', { name: 'Hemos comido esto' })).toHaveCount(0)
  await expect(page.getByText(/^comido [1-9][\d.]* \/ [\d.]+ kcal/).first()).toBeVisible()
  // El resumen de pendientes sigue contando las comidas sin confirmar.
  await expect(page.getByText(/\d+ comidas? por confirmar/)).toBeVisible()

  if (SHOTS_DIR && testInfo.project.name === 'mobile-chrome') {
    await shoot(page, 'hoy-confirmada', '/', async () => {
      await expand(page, 'Lentejas con verduras y pollo')
      await expect(mealCard(page, 'Lentejas con verduras y pollo').getByText(/^Confirmada/)).toBeVisible()
    })
    await page.setViewportSize({ width: 412, height: 915 })
    await page.emulateMedia({ colorScheme: 'light' })
    await page.goto('/')
  }

  // En Stock, la pechuga ha bajado y está abierta
  await page.getByRole('navigation').getByRole('link', { name: 'Stock', exact: true }).click()
  const quantityAfter = await page.getByRole('link', { name: /Pechuga de pollo/ }).textContent()
  expect(quantityAfter).toContain('1 abierto')
  expect(quantityAfter).toMatch(/\d+ g/)
  expect(quantityAfter).not.toContain('500 g')

  // Deshacer devuelve la cantidad
  await page.getByRole('navigation').getByRole('link', { name: 'Hoy', exact: true }).click()
  await expand(page, 'Lentejas con verduras y pollo')
  await lunch.getByRole('button', { name: 'Más acciones de esta comida' }).click()
  await lunch.getByRole('menuitem', { name: /^Deshacer/ }).click()
  await expect(lunch.getByRole('link', { name: 'Hemos comido esto' })).toBeVisible()
  await page.getByRole('navigation').getByRole('link', { name: 'Stock', exact: true }).click()
  await expect(page.getByRole('link', { name: /Pechuga de pollo/ }).getByText('500 g')).toBeVisible()

  // Otra comida fuera de casa: guardar sin tocar el stock
  await page.getByRole('navigation').getByRole('link', { name: 'Hoy', exact: true }).click()
  const breakfast = mealCard(page, 'Tostada con pavo')
  await expand(page, 'Tostada con pavo')
  await breakfast.getByRole('link', { name: 'Fuera', exact: true }).click()
  await page.getByRole('button', { name: 'Guardar' }).click()
  await expand(page, 'Tostada con pavo')
  await expect(breakfast.getByText('fuera (normal)', { exact: true })).toBeVisible()

  // «Otra cosa»: la merienda se cambia por pechuga del stock; entra con la cantidad recomendada (mejora 84), se corrige
  // a 100 g y bajan 100 g del stock con sus kcal reales
  await page.goto(`/comida/${today}/snack`)
  await page.getByRole('button', { name: 'Otra cosa' }).click()
  await pickOption(page, 'Añadir plato, sobras o alimento', 'Pechuga de pollo')
  await expect(page.getByText(/^recomendado: \d+ g$/)).toBeVisible()
  await page.getByRole('textbox', { name: 'Pechuga de pollo' }).fill('100')
  await expect(page.getByText('≈ 110 kcal')).toBeVisible()
  await page.getByRole('button', { name: 'Confirmar' }).click()
  const snack = mealCard(page, 'Yogur natural')
  await expand(page, 'Yogur natural')
  await expect(snack.getByText('otra cosa', { exact: true })).toBeVisible()
  await page.getByRole('navigation').getByRole('link', { name: 'Stock', exact: true }).click()
  await expect(page.getByRole('link', { name: /Pechuga de pollo/ }).getByText('400 g')).toBeVisible()
})

test('consumo: editar una comida confirmada con ✕ devuelve al stock lo quitado y «Comí otra cosa» abre la pantalla en «Otra cosa»', async ({ page }, testInfo) => {
  const today = isoDaysAgo(0)
  await page.clock.setFixedTime(new Date(`${today}T22:00:00`))
  await setupHouse(page, `edicion+${testInfo.project.name}-${Date.now()}@test.local`)

  await page.goto('/stock/nuevo')
  await pickOption(page, 'Alimento', 'Pechuga de pollo')
  await page.getByLabel('Cantidad').fill('500')
  await page.getByRole('button', { name: 'Añadir', exact: true }).click()
  await expect(page).toHaveURL(/\/stock\?sitio=fridge/)

  await page.goto(`/comida/${today}/lunch`)
  await page.getByRole('button', { name: 'Confirmar' }).click()
  const lunch = mealCard(page, 'Lentejas con verduras y pollo')
  await expand(page, 'Lentejas con verduras y pollo')
  await expect(lunch.getByText('Confirmada', { exact: true })).toBeVisible()

  // Editar: quitar la pechuga (✕) y guardar; la pechuga que había salido del stock vuelve entera.
  await lunch.getByRole('button', { name: 'Más acciones de esta comida' }).click()
  await lunch.getByRole('menuitem', { name: /^Cambiar/ }).click()
  await page.getByRole('button', { name: /^Opciones de Pechuga de pollo/ }).first().click()
  await page.getByRole('menuitem', { name: /^Quitar/ }).click()
  await page.getByRole('button', { name: 'Guardar cambios' }).click()
  await expect(page).not.toHaveURL(/\/comida\//)
  await page.getByRole('navigation').getByRole('link', { name: 'Stock', exact: true }).click()
  await expect(page.getByRole('link', { name: /Pechuga de pollo/ }).getByText('500 g')).toBeVisible()

  // «Comí otra cosa» desde la tarjeta abre la pantalla ya en «Otra cosa».
  await page.getByRole('navigation').getByRole('link', { name: 'Hoy', exact: true }).click()
  const snack = mealCard(page, 'Yogur natural')
  await expand(page, 'Yogur natural')
  await snack.getByRole('link', { name: 'Otra cosa' }).click()
  await expect(page.getByRole('heading', { name: '¿Qué comiste?' })).toBeVisible()
})

test('consumo: «Se acabó» de lo «a ojo» al confirmar lo quita de Stock y deshacer la comida lo devuelve', async ({ page }, testInfo) => {
  const today = isoDaysAgo(0)
  await page.clock.setFixedTime(new Date(`${today}T22:00:00`))
  await setupHouse(page, `acabo+${testInfo.project.name}-${Date.now()}@test.local`)

  // Las espinacas están en casa («hay»).
  await page.goto('/stock/nuevo')
  await pickOption(page, 'Alimento', 'Espinacas frescas')
  await page.getByRole('button', { name: 'Hay en casa' }).click()
  await expect(page).toHaveURL(/\/stock\?sitio=/)
  const inStock = page.getByRole('button', { name: 'Se acabó: Espinacas frescas' })
  await expect(inStock).toBeVisible()

  await page.goto(`/comida/${today}/lunch`)
  // «Revisar stock» llega plegado si nada necesita atención.
  const reviewStock = page.getByRole('button', { name: /^Revisar stock/ })
  if ((await reviewStock.getAttribute('aria-expanded')) === 'false') await reviewStock.click()
  const byEye = page.getByRole('group', { name: 'A ojo' })
  await byEye.getByRole('button', { name: 'No queda: Espinacas frescas' }).click()
  await expect(byEye.getByRole('button', { name: 'Deshacer: No queda Espinacas frescas' })).toBeVisible()
  await page.getByRole('button', { name: 'Confirmar' }).click()
  const lunch = mealCard(page, 'Lentejas con verduras y pollo')
  await expand(page, 'Lentejas con verduras y pollo')
  await expect(lunch.getByText('Confirmada', { exact: true })).toBeVisible()

  // En Stock ya no hay.
  await page.goto('/stock?sitio=fridge')
  await expect(inStock).toHaveCount(0)

  // Editar: la marca sigue puesta aunque ya «no haya».
  await page.goto('/')
  await expand(page, 'Lentejas con verduras y pollo')
  await lunch.getByRole('button', { name: 'Más acciones de esta comida' }).click()
  await lunch.getByRole('menuitem', { name: /^Cambiar/ }).click()
  await expect(page.getByRole('button', { name: 'Deshacer: No queda Espinacas frescas' })).toBeVisible()

  // Deshacer la comida las devuelve a «hay».
  await page.goto('/')
  await expand(page, 'Lentejas con verduras y pollo')
  await lunch.getByRole('button', { name: 'Más acciones de esta comida' }).click()
  await lunch.getByRole('menuitem', { name: /^Deshacer/ }).click()
  await expect(lunch.getByRole('link', { name: 'Hemos comido esto' })).toBeVisible()
  await page.goto('/stock?sitio=fridge')
  await expect(inStock).toBeVisible()
})

test('cena libre: «Copiosa» sube lo comido, se queda al recargar y «Normal» lo devuelve', async ({ page }, testInfo) => {
  const today = isoDaysAgo(0)
  await page.clock.setFixedTime(new Date(`${today}T22:00:00`))
  await setupHouse(page, `libre+${testInfo.project.name}-${Date.now()}@test.local`, FREE_DINNER_JSON)

  await page.goto('/')
  const dinner = page.locator('article').filter({ hasText: 'Cena' })
  await dinner.getByRole('button', { name: /Cena/ }).click()
  const eaten = async () => {
    const text = (await page.getByText(/^comido [\d.]+ \/ [\d.]+ kcal/).first().textContent()) ?? ''
    return Number(/comido ([\d.]+) /.exec(text)?.[1].replaceAll('.', ''))
  }
  const before = await eaten()
  const sizes = dinner.getByRole('group', { name: /Cómo fue (tu|la) cena libre/ })

  await sizes.getByRole('button', { name: 'Copiosa' }).click()
  await expect(sizes.getByRole('button', { name: 'Copiosa' })).toHaveAttribute('aria-pressed', 'true')
  await expect.poll(eaten).toBeGreaterThan(before)

  // Sigue marcada al recargar y la cabecera plegada lo dice.
  await page.reload()
  await expect(page.getByRole('button', { name: /Comida libre · copiosa/ })).toBeVisible()
  await expect.poll(eaten).toBeGreaterThan(before)

  if (SHOTS_DIR && testInfo.project.name === 'mobile-chrome') {
    await page.setViewportSize(SHOT_SIZE)
    for (const scheme of ['light', 'dark'] as const) {
      await page.emulateMedia({ colorScheme: scheme })
      await page.goto('/')
      const card = page.locator('article').filter({ hasText: 'Comida libre' })
      const toggle = card.locator('button[aria-expanded]').first()
      if ((await toggle.getAttribute('aria-expanded')) === 'true') await toggle.click()
      await card.screenshot({ path: `${SHOTS_DIR}/libre-plegada-${scheme}.png` })
      await toggle.click()
      await expect(card.getByRole('group', { name: /Cómo fue (tu|la) cena libre/ })).toBeVisible()
      await card.screenshot({ path: `${SHOTS_DIR}/libre-abierta-${scheme}.png` })
    }
  }

  // Nunca sale en «Pendientes».
  await page.goto('/pendientes')
  await expect(page.getByText('Cena')).toHaveCount(0)

  await page.goto('/')
  await page.getByRole('button', { name: /Comida libre · copiosa/ }).click()
  await page.getByRole('group', { name: /Cómo fue (tu|la) cena libre/ }).getByRole('button', { name: 'Normal' }).click()
  await expect(page.getByRole('button', { name: /Comida libre · copiosa/ })).toHaveCount(0)
  await expect.poll(eaten).toBe(before)
})

test('fuera con estimación: escribir, «Calcular», confirmar y «Hoy» enseña las kcal estimadas', async ({ page }, testInfo) => {
  const today = isoDaysAgo(0)
  await page.clock.setFixedTime(new Date(`${today}T22:00:00`))
  await setupHouse(page, `estimar+${testInfo.project.name}-${Date.now()}@test.local`)

  await page.goto(`/comida/${today}/lunch`)
  await page.getByRole('button', { name: 'Fuera' }).click()
  // Sin la función real: con GEMINI_FAKE=1 en el Supabase local, kcal = 300 + 10 × palabras (7 palabras → 370).
  await page.getByRole('textbox', { name: '¿Qué comiste?' }).fill('Menú del día con lentejas y flan')
  await page.getByRole('button', { name: 'Calcular' }).click()
  await expect(page.getByRole('textbox', { name: 'Kcal de Daniel' })).toHaveValue('370')
  await expect(page.getByText('Estimado con Gemini · puedes corregirlo')).toBeVisible()
  await page.getByRole('button', { name: 'Guardar' }).click()

  await expect(page).toHaveURL(/\/$/)
  await expand(page, 'Lentejas con verduras y pollo')
  await expect(page.getByText('370 kcal estimadas', { exact: true })).toBeVisible()
  // Issue #112: el resumen marca la parte estimada del total.
  await expect(page.getByText('~370 kcal estimadas')).toBeVisible()
  await expect(page.getByText('Menú del día con lentejas y flan')).toBeVisible()
})
