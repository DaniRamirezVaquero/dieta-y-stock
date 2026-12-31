import { readFileSync } from 'node:fs'
import { expect, test, type Page } from '@playwright/test'
import { addMeasurementFromProfile, createHousehold, PASSWORD, pickOption, signUp, createManualProfile, saveProfileGroup, startProfile } from './helpers.js'

const DIET_JSON = readFileSync('src/test/fixtures/dieta-hoy.json', 'utf-8')
// La dieta de prueba con una media mañana de yogur, para probar el batido que la sustituye.
function dietWithMidMorning(): string {
  const diet = JSON.parse(DIET_JSON)
  const option = { nombre: 'Yogur de media mañana', texto: null, elementos: [{ alimento: 'Yogur natural', cantidad: 1, unidad: 'ud' }] }
  diet.comidas.push({ comida: 'media_manana', semana: null, dia: null, libre: false, opciones: [option] })
  return JSON.stringify(diet)
}
// Si se define, el test deja capturas de «Hoy» y de la ficha a 390 px en claro y en oscuro.
const SHOTS_DIR = process.env.SHOTS_DIR
const WEEK_DAYS = 7

function isoDaysAgo(days: number): string {
  const date = new Date()
  date.setDate(date.getDate() - days)
  const month = String(date.getMonth() + 1).padStart(2, '0')
  return `${date.getFullYear()}-${month}-${String(date.getDate()).padStart(2, '0')}`
}

async function signIn(page: Page, email: string) {
  await page.goto('/entrar')
  await page.getByLabel('Email').fill(email)
  await page.getByLabel('Contraseña', { exact: true }).fill(PASSWORD)
  await page.getByRole('button', { name: 'Entrar', exact: true }).click()
  await expect(page.getByRole('link', { name: 'Hoy', exact: true })).toBeVisible()
}

async function signOut(page: Page) {
  await page.getByRole('link', { name: 'Más', exact: true }).click()
  await page.getByText('Ajustes').click()
  await page.getByRole('button', { name: 'Cerrar sesión' }).click()
}

async function fillProfile(page: Page, birthDate: string, height: string) {
  await page.getByLabel('Nacimiento').fill(birthDate)
  await page.getByLabel('Altura (cm)').fill(height)
}

// Guarda el perfil nuevo (nace en Recomendado) y lo pasa a Manual.
async function saveProfile(page: Page) {
  await createManualProfile(page)
}

async function addMeasurement(page: Page, weight: string, bodyFat: string) {
  await addMeasurementFromProfile(page, weight, bodyFat)
}

// Solo la comida de «Ahora» viene desplegada y cuál sea depende de la hora: se despliegan todas para no depender de ella.
async function expandMeals(page: Page) {
  await expect(page.locator('article').first()).toBeVisible()
  // Recién confirmada, la tarjeta está un instante bajo la tapa antes de recogerse.
  await expect(page.locator('[data-confirm-lid]')).toHaveCount(0)
  // «Cambiar …» y el aviso de proteína también llevan aria-expanded: solo las cabeceras de comida.
  const toggles = page.locator('article button[aria-expanded="false"]:not([aria-haspopup])').filter({ hasNotText: /^Cambiar|de proteína/ })
  while ((await toggles.count()) > 0) await toggles.first().click()
}

// Por texto, no por título: con platos distintos el plato va en la fila de cada persona, no en el h2.
const mealCard = (page: Page, dish: string) => page.locator('article').filter({ hasText: dish })

// Suma de las cantidades de una persona en una comida (todas en gramos en los platos de estas pruebas).
async function totalQuantity(card: ReturnType<typeof mealCard>, name: string): Promise<number> {
  const panel = card.locator('div.rounded-inner').filter({ hasText: name })
  const texts = await panel.locator('.text-quantity').allTextContents()
  return texts.reduce((sum, text) => sum + Number.parseFloat(text.replace('.', '').replace(',', '.')), 0)
}

async function takeShots(page: Page, date: string) {
  await page.setViewportSize({ width: 390, height: 844 })
  for (const scheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme: scheme })
    await page.goto(`/?dia=${date}&vista=casa`)
    await expandMeals(page)
    await expect(page.getByRole('heading', { name: 'Lentejas con verduras y pollo' })).toBeVisible()
    await page.screenshot({ path: `${SHOTS_DIR}/hoy-${scheme}.png`, fullPage: true })
    await page.goto(`/ficha/${date}/lunch`)
    await page.getByRole('button', { name: 'Cómo repartirlo' }).click()
    await expect(page.getByText('Repite hasta terminar de servir.')).toBeVisible()
    await page.screenshot({ path: `${SHOTS_DIR}/ficha-${scheme}.png`, fullPage: true })
    await page.goto('/mas')
    await page.getByRole('link', { name: 'Perfil de Laura' }).click()
    await expect(page.getByRole('heading', { name: 'Comidas y batido' })).toBeVisible()
    await page.screenshot({ path: `${SHOTS_DIR}/perfil-comidas-${scheme}.png`, fullPage: true })
    await page.goto('/mas/alimentos')
    await page.getByRole('link', { name: /Pechuga de pollo/ }).first().click()
    await expect(page.getByRole('heading', { name: 'Raciones' })).toBeVisible()
    await page.screenshot({ path: `${SHOTS_DIR}/alimento-raciones-${scheme}.png`, fullPage: true })
  }
}

test('Hoy reparte los gramos entre los dos, añade el batido solo a Daniel y abre la ficha de cocina', async ({ page }, testInfo) => {
  const stamp = `${testInfo.project.name}-${Date.now()}`
  const adminEmail = `hoy-admin+${stamp}@test.local`
  const partnerEmail = `hoy-pareja+${stamp}@test.local`
  const startsOn = isoDaysAgo(WEEK_DAYS)
  // Hora fija (las 20:00 de hoy), como en consumption.spec: el test no depende de la hora ni del día en que corra.
  await page.clock.setFixedTime(new Date(`${isoDaysAgo(0)}T20:00:00`))

  // Daniel crea la casa y la pareja se une
  await signUp(page, adminEmail)
  await createHousehold(page, 'Casa de Daniel', 'Daniel')
  await page.getByRole('link', { name: 'Más', exact: true }).click()
  await page.getByText('Ajustes').click()
  const code = (await page.getByText(/^[A-Z0-9]{4}-[A-Z0-9]{4}$/).textContent()) ?? ''
  await page.getByRole('button', { name: 'Cerrar sesión' }).click()

  await signUp(page, partnerEmail)
  await page.getByRole('button', { name: /Me invitan/ }).click()
  await page.getByLabel('Código de la casa').fill(code)
  await page.getByLabel('Tu nombre').fill('Laura')
  await page.getByRole('button', { name: 'Unirme' }).click()
  await signOut(page)

  // Daniel: catálogo inicial, perfil con batido y medida, dieta
  await signIn(page, adminEmail)
  await page.getByRole('link', { name: 'Más', exact: true }).click()
  await page.getByRole('link', { name: 'Alimentos' }).click()
  await page.getByRole('button', { name: 'Cargar alimentos y platos' }).click()
  await expect(page.getByText('Pechuga de pollo')).toBeVisible()

  await page.goto('/mas')
  await page.getByRole('link', { name: 'Perfil de Daniel' }).click()
  await startProfile(page)
  await page.getByRole('button', { name: 'Hombre' }).click()
  await page.getByRole('button', { name: 'Perder grasa' }).click()
  await fillProfile(page, '1990-05-10', '178')
  await saveProfile(page)
  await page.getByRole('button', { name: /^Objetivo/ }).click()
  await page.getByLabel('Proteína (g/kg)').fill('2,6')
  await saveProfileGroup(page)
  await page.getByRole('button', { name: /^Comidas y batido/ }).click()
  await page.getByRole('checkbox', { name: 'Usar el batido de whey' }).check()
  await expect(page.getByRole('button', { name: /^Proteína del batido/ })).toContainText('Proteína whey')
  await saveProfileGroup(page)
  await addMeasurement(page, '83', '22')

  await page.goto('/mas/dietas/importar')
  await page.getByRole('button', { name: '¿Gemini no puede? Hazlo a mano' }).click()
  await page.getByLabel('JSON de la dieta').fill(DIET_JSON)
  await page.getByRole('button', { name: 'Revisar dieta' }).click()
  await expect(page.getByRole('heading', { name: 'Revisa la dieta' })).toBeVisible()
  await page.getByLabel('Empieza el').fill(startsOn)
  await page.getByRole('button', { name: 'Guardar y elegir las opciones' }).click()
  await expect(page.getByRole('heading', { name: 'Elige tus opciones' })).toBeVisible()
  await signOut(page)

  // Laura: perfil y medida, sin batido
  await signIn(page, partnerEmail)
  await page.getByRole('link', { name: 'Más', exact: true }).click()
  await page.getByRole('link', { name: 'Perfil de Laura' }).click()
  await startProfile(page)
  await page.getByRole('button', { name: 'Mujer' }).click()
  await page.getByRole('button', { name: 'Perder grasa' }).click()
  await fillProfile(page, '1992-03-01', '165')
  await saveProfile(page)
  await addMeasurement(page, '60', '28')

  // Hoy: los gramos son distintos para cada uno
  await page.getByRole('link', { name: 'Hoy', exact: true }).click()
  await expandMeals(page)
  // «Hoy» abre en «Mi día»: Laura solo ve lo suyo
  await expect(mealCard(page, 'Salmón a la plancha con patatas cocidas').getByRole('group', { name: 'Laura', exact: true })).toBeVisible()
  await expect(page.getByRole('group', { name: 'Daniel', exact: true })).toHaveCount(0)
  await page.getByRole('button', { name: 'Casa', exact: true }).click()
  await expandMeals(page)
  const dinner = mealCard(page, 'Salmón a la plancha con patatas cocidas')
  const lunchCard = mealCard(page, 'Lentejas con verduras y pollo')
  await expect(dinner.getByRole('group', { name: 'Daniel', exact: true })).toBeVisible()
  await expect(dinner.getByRole('group', { name: 'Laura', exact: true })).toBeVisible()
  const daniel = (await totalQuantity(lunchCard, 'Daniel')) + (await totalQuantity(dinner, 'Daniel'))
  const laura = (await totalQuantity(lunchCard, 'Laura')) + (await totalQuantity(dinner, 'Laura'))
  // Con el tope a la redistribución (fase 30) el total de Daniel puede quedar por debajo: basta con que sean distintos.
  expect(daniel).not.toBe(laura)

  // El batido solo es de Daniel
  const panels = (name: string) => page.locator('article').getByRole('group', { name, exact: true })
  await expect(panels('Daniel').getByText('+ Batido')).toBeVisible()
  await expect(panels('Laura').getByText('+ Batido')).toHaveCount(0)

  // La ficha de cocina del almuerzo
  const lunch = mealCard(page, 'Lentejas con verduras y pollo')
  await lunch.getByRole('link', { name: 'Ver ficha' }).click()
  await expect(page.getByRole('heading', { level: 1, name: 'Lentejas con verduras y pollo' })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Pasos' })).toBeVisible()
  // «Cómo repartirlo» llega plegado; unas lentejas abren en cucharones.
  await page.getByRole('button', { name: 'Cómo repartirlo' }).click()
  await expect(page.getByRole('button', { name: 'Cucharones', exact: true })).toHaveAttribute('aria-pressed', 'true')
  await page.getByLabel('Peso de la comida cocinada, sin la olla (g)').fill('1800')
  await expect(page.getByRole('list', { name: 'Gramos para cada uno' }).getByRole('listitem')).toHaveCount(2)

  // Desde «Mi día» confirma lo suyo y, con la casilla, no queda nada de esa comida para Daniel
  await page.goto('/')
  // Se vuelve a lo último que se eligió; aquí interesa lo propio.
  await page.getByRole('button', { name: 'Mi día', exact: true }).click()
  await expandMeals(page)
  await lunch.getByRole('link', { name: /^H(e|emos) comido esto$/ }).click()
  await page.getByRole('checkbox', { name: /^Daniel también: comió lo del plan/ }).check()
  await page.getByRole('button', { name: 'Confirmar' }).click()
  await expect(page).toHaveURL(/\/(\?dia=[\d-]+)?$/)
  await expandMeals(page)
  await expect(lunch.getByText('Confirmada', { exact: true })).toBeVisible()
  // El desayuno lo confirma solo para sí: en «Casa» falta lo de Daniel
  const breakfast = mealCard(page, 'Tostada con pavo')
  // «He comido esto» abre la revisión; sin tocar nada, confirmar guarda lo del plan.
  await breakfast.getByRole('link', { name: 'He comido esto' }).click()
  await page.getByRole('button', { name: 'Confirmar' }).click()
  await expect(page).toHaveURL(/\/(\?dia=[\d-]+)?$/)
  await expandMeals(page)
  await expect(breakfast.getByText('Confirmada', { exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'Casa', exact: true }).click()
  await expandMeals(page)
  await expect(breakfast.getByRole('link', { name: 'Confirmar lo de Daniel' })).toBeVisible()
  await lunch.getByRole('button', { name: 'Más acciones de esta comida' }).click()
  await expect(lunch.getByRole('menuitem', { name: /^Deshacer lo de Daniel/ })).toBeVisible()

  if (SHOTS_DIR && testInfo.project.name === 'mobile-chrome') {
    const date = isoDaysAgo(0)
    await takeShots(page, date)
  }
})

// Captura de la pantalla tal como está, a 390 px en claro y en oscuro (solo con SHOTS_DIR y en un proyecto).
async function shotBoth(page: Page, testInfo: { project: { name: string } }, name: string) {
  if (!SHOTS_DIR || testInfo.project.name !== 'mobile-chrome') return
  await page.setViewportSize({ width: 390, height: 844 })
  for (const scheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme: scheme })
    await page.screenshot({ path: `${SHOTS_DIR}/${name}-${scheme}.png`, fullPage: true, animations: 'disabled' })
  }
  await page.emulateMedia({ colorScheme: null })
}

type DayOptions = { target: string; min: string; pollo: boolean; replacesMidMorning?: boolean }

// Casa con la dieta de prueba, el batido de whey activado y, si se pide, pechuga de pollo en la nevera.
async function setupBatidoDay(page: Page, testInfo: { project: { name: string } }, opts: DayOptions) {
  const stamp = `${testInfo.project.name}-${Date.now()}`
  // Hora fija (las 20:00 de hoy): todas las comidas han empezado y el resultado no depende de cuándo corra.
  await page.clock.setFixedTime(new Date(`${isoDaysAgo(0)}T20:00:00`))

  await signUp(page, `batido-admin+${stamp}@test.local`)
  await createHousehold(page, 'Casa de Daniel', 'Daniel')
  await page.getByRole('link', { name: 'Más', exact: true }).click()
  await page.getByRole('link', { name: 'Alimentos' }).click()
  await page.getByRole('button', { name: 'Cargar alimentos y platos' }).click()
  await expect(page.getByText('Pechuga de pollo')).toBeVisible()

  // El batido se activa aquí y no en el seed: con él activado el comodín cambiaría los demás E2E.
  await page.goto('/mas')
  await page.getByRole('link', { name: 'Perfil de Daniel' }).click()
  await startProfile(page)
  await page.getByRole('button', { name: 'Hombre' }).click()
  await page.getByRole('button', { name: 'Perder grasa' }).click()
  await fillProfile(page, '1990-05-10', '178')
  await saveProfile(page)
  await page.getByRole('button', { name: /^Objetivo/ }).click()
  await page.getByLabel('Proteína (g/kg)').fill(opts.target)
  await page.getByLabel('Proteína mínima (g/kg)').fill(opts.min)
  await saveProfileGroup(page)
  await page.getByRole('button', { name: /^Comidas y batido/ }).click()
  await page.getByRole('checkbox', { name: 'Usar el batido de whey' }).check()
  await expect(page.getByRole('button', { name: /^Proteína del batido/ })).toContainText('Proteína whey')
  if (opts.replacesMidMorning) {
    await page.getByRole('button', { name: 'Media mañana' }).click()
    await page.getByRole('checkbox', { name: 'El batido sustituye a la comida' }).check()
    await shotBoth(page, testInfo, 'perfil-ajuste')
  }
  await saveProfileGroup(page)
  await addMeasurement(page, '83', '22')

  await page.goto('/mas/dietas/importar')
  await page.getByRole('button', { name: '¿Gemini no puede? Hazlo a mano' }).click()
  await page.getByLabel('JSON de la dieta').fill(opts.replacesMidMorning ? dietWithMidMorning() : DIET_JSON)
  await page.getByRole('button', { name: 'Revisar dieta' }).click()
  await expect(page.getByRole('heading', { name: 'Revisa la dieta' })).toBeVisible()
  await page.getByLabel('Empieza el').fill(isoDaysAgo(WEEK_DAYS))
  await page.getByRole('button', { name: 'Guardar y elegir las opciones' }).click()
  await expect(page.getByRole('heading', { name: 'Elige tus opciones' })).toBeVisible()

  if (opts.pollo) {
    await page.goto('/stock/nuevo')
    await pickOption(page, 'Alimento', 'Pechuga de pollo')
    await page.getByLabel('Cantidad').fill('500')
    await page.getByRole('button', { name: 'Añadir', exact: true }).click()
    await expect(page.getByRole('link', { name: /Pechuga de pollo/ })).toBeVisible()
  }
}

test('Si la previsión de proteína no llega al mínimo, «Hoy» propone el batido y se añade con un toque', async ({ page }, testInfo) => {
  await setupBatidoDay(page, testInfo, { target: '2', min: '2', pollo: false })

  // Hoy: sin nada comido no hay previsión; con el desayuno saltado, sí.
  await page.getByRole('link', { name: 'Hoy', exact: true }).click()
  await expandMeals(page)
  await expect(page.getByText(/Te faltan ~\d+ g de proteína/)).toHaveCount(0)
  const breakfast = mealCard(page, 'Tostada con pavo')
  // Por el formulario: así no queda otro «Deshacer» a la vista además del del batido.
  await breakfast.getByRole('link', { name: /^H(e|emos) comido esto$/ }).click()
  // Las fichas de «Hoy» también se llaman «Saltada»: se espera a estar ya en el formulario.
  await expect(page.getByRole('heading', { name: 'Tostada con pavo', level: 1 })).toBeVisible()
  await page.getByRole('button', { name: 'Saltada', exact: true }).click()
  // Sin nada que gastar del stock, el botón se llama «Guardar».
  await page.getByRole('button', { name: /^(Confirmar|Guardar)$/ }).click()
  await expandMeals(page)

  const warning = page.getByRole('group', { name: 'Aviso de proteína' }).filter({ hasText: /Te faltan ~\d+ g de proteína/ })
  await expect(warning).toBeVisible()
  await warning.getByRole('button', { expanded: false }).click()
  await shotBoth(page, testInfo, 'aviso-batido')
  await warning.getByRole('button', { name: /^(Añadir|Subir el) batido/ }).click()
  await expect(page.getByText(/^Batido (añadido|subido a .*) en /)).toBeVisible()
  // El batido queda en la tarjeta de esa comida, con su «⋯», y el aviso ya no sale.
  await expect(page.getByText('+ Batido')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Opciones de Batido' })).toBeVisible()
  await expect(page.getByText(/Te faltan ~\d+ g de proteína/)).toHaveCount(0)
  await shotBoth(page, testInfo, 'comida-con-batido')

  // «Deshacer» lo quita y el aviso vuelve.
  await page.getByRole('button', { name: 'Deshacer' }).click()
  await expect(page.getByRole('button', { name: 'Opciones de Batido' })).toHaveCount(0)
  await expect(page.getByText(/Te faltan ~\d+ g de proteína/)).toBeVisible()
})

// Desayuno saltado: de ahí sale la previsión (sin nada comido no se prevé).
async function skipBreakfast(page: Page) {
  await page.getByRole('link', { name: 'Hoy', exact: true }).click()
  await expandMeals(page)
  await mealCard(page, 'Tostada con pavo').getByRole('button', { name: 'Saltada', exact: true }).click()
  await expect(page.getByText(/^Apuntado que (te has|os habéis) saltado el desayuno\.$/)).toBeVisible()
  await expandMeals(page)
}

test('Si aun con el batido falta proteína, el aviso sugiere lo que hay en casa y un toque lo añade', async ({ page }, testInfo) => {
  await page.clock.setFixedTime(new Date(`${isoDaysAgo(0)}T20:00:00`))
  await setupBatidoDay(page, testInfo, { target: '2', min: '2', pollo: true })
  await skipBreakfast(page)

  const warning = page.getByRole('group', { name: 'Aviso de proteína' }).filter({ hasText: /Te faltan ~\d+ g de proteína/ })
  await warning.getByRole('button', { expanded: false }).click()
  await expect(warning.getByText(/Aun así faltan/)).toBeVisible()
  const suggestion = warning.getByRole('button', { name: /de pechuga de pollo en la merienda/ })
  await expect(suggestion).toBeVisible()
  await shotBoth(page, testInfo, 'aviso-sugerencias')
  await suggestion.click()
  await expect(page.getByText(/^Pechuga de pollo añadido en la merienda/)).toBeVisible()
  await expect(page.getByText('+ Pechuga de pollo')).toBeVisible()
})

test('Sin batido en el plan, el aviso propone «Añadir batido» y la comida lo enseña', async ({ page }, testInfo) => {
  await page.clock.setFixedTime(new Date(`${isoDaysAgo(0)}T20:00:00`))
  await setupBatidoDay(page, testInfo, { target: '1.6', min: '1.6', pollo: false })
  await skipBreakfast(page)

  const warning = page.getByRole('group', { name: 'Aviso de proteína' }).filter({ hasText: /Te faltan ~\d+ g de proteína/ })
  await expect(warning).toBeVisible()
  await warning.getByRole('button', { expanded: false }).click()
  await shotBoth(page, testInfo, 'anadir-batido')
  await warning.getByRole('button', { name: /^Añadir batido/ }).click()
  await expect(page.getByText(/^Batido añadido en /)).toBeVisible()
  await expect(page.getByText('+ Batido')).toBeVisible()
  await shotBoth(page, testInfo, 'anadir-batido-hecho')
})

test('Con «El batido sustituye a la comida», la media mañana de «Hoy» es solo el batido', async ({ page }, testInfo) => {
  await setupBatidoDay(page, testInfo, { target: '3', min: '2', pollo: false, replacesMidMorning: true })

  await page.getByRole('link', { name: 'Hoy', exact: true }).click()
  await expandMeals(page)
  const midMorning = page.getByRole('article').filter({ has: page.getByRole('button', { name: /Media mañana/ }) })
  await expect(midMorning.getByRole('heading', { name: 'Batido' })).toBeVisible()
  await expect(midMorning.getByText('+ Batido')).toHaveCount(0)
  // La opción del plan de la media mañana ya no está.
  await expect(midMorning.getByText(/yogur/i)).toHaveCount(0)
  await shotBoth(page, testInfo, 'hoy-batido-sustituye')
})
