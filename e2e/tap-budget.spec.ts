import { writeSync } from 'node:fs'
import { expect, test, type Locator, type Page } from '@playwright/test'
import { addMeasurementFromProfile, createHousehold, currentMonday, importDietStartingToday, signUp } from './helpers.js'

// Presupuesto de toques de toda la aplicación (mejora 97, issue #113).
//
// Qué cuenta como toque: tocar un control (botón, enlace, casilla, radio, desplegable) y tocar un campo para
// rellenarlo (escribir dentro no suma por tecla). No cuentan los pasos automáticos ni las esperas de red.
// Cada flujo parte de su pantalla de entrada ya abierta (Hoy, Plan, Compra, Stock o Más): llegar a ella por la
// barra inferior es el toque común a todo y no se imputa al flujo. La preparación (cuenta, catálogo, perfil,
// dieta) tampoco cuenta: es el estado de partida, no el flujo.
//
// Las cifras son las medidas hoy en la app real: un suelo de regresión, no una meta. Si un cambio añade un
// toque a un flujo, este test falla; subir el presupuesto exige hacerlo en el mismo cambio y decir por qué.
// Si un flujo baja de toques, se baja su cifra aquí en el mismo cambio.
//
// La revisión completa de la app que pide la issue encontró tres flujos que hoy pasan de su presupuesto:
// confirmar o cambiar una comida que no es la de «Ahora» en Hoy (#124), deshacer una confirmación (#125) y
// trasladar o abrir un envase en Stock (#126). No se fijan aquí como suelo: salen como issues nuevas para
// corregirlos y, al corregirlos, entran en esta tabla.
const BUDGET = {
  // Hoy: lo diario, en la comida de «Ahora» (la que nace desplegada).
  cambiarComidaHoy: 2, // «Cambiar desayuno» + la opción elegida
  confirmarTalCual: 2, // «He/Hemos comido esto» + «Confirmar»
  saltada: 1, // «Saltada», con «Deshacer» en el aviso
  verFicha: 1, // «Ver ficha»
  fueraDeCasa: 2, // «Fuera» + «Guardar»
  // Plan: lo semanal.
  cambiarOpcionPlan: 2, // el día + la opción
  marcarFueraPlan: 3, // el día + el chip «En casa» + la casilla de la persona
  // Compra: marcar es lo caliente; el resto, semanal. La tienda va abierta, como queda tras desplegarla una
  // vez (se recuerda entre visitas; en la primera visita solo Mercadona nace abierta).
  marcarComprado: 1, // la casilla de la fila
  desmarcarComprado: 2, // desplegar «Comprado (N)» + la casilla
  anadirExtraCompra: 5, // «+» + buscar + elegir + «Añadir a la lista» + «Cerrar» (la hoja queda para añadir más)
  // Stock: lo semanal tras la compra.
  anadirAlStock: 6, // «Añadir al stock» + abrir el selector + buscar + elegir + la cantidad + «Añadir»
  usarDelStock: 3, // el alimento + la cantidad + «Usar»
  repasarStock: 3, // «Repasar el stock» + el ajuste de una fila + «Guardar 1 cambio»
  // Más: llegar y guardar, sin confirmaciones redundantes.
  apuntarPeso: 4, // «Progreso» + «Apuntar peso de hoy» + el peso + «Guardar»
  guardarPerfil: 2, // «Perfil» + «Guardar perfil»
  editarAlimento: 4, // «Alimentos» + buscar + el alimento + «Guardar»
  llegarADietas: 1, // «Dietas»
  llegarAAvisos: 2, // desplegar «Ajustes» + «Avisos»
} as const

type Flow = keyof typeof BUDGET

// Contador de toques de un flujo: todo toque del flujo pasa por aquí y al final se contrasta con su presupuesto.
class Taps {
  private count = 0

  async tap(target: Locator) {
    this.count += 1
    await target.click()
  }

  async check(target: Locator) {
    this.count += 1
    await target.check()
  }

  // Tocar el campo y escribir: un toque, no uno por tecla.
  async fill(target: Locator, value: string) {
    this.count += 1
    await target.fill(value)
  }

  within(flow: Flow) {
    expect(this.count, `«${flow}» cuesta ${this.count} toques y su presupuesto es ${BUDGET[flow]}`).toBeLessThanOrEqual(
      BUDGET[flow],
    )
  }
}

const mealCard = (page: Page, meal: string) =>
  page.locator('article').filter({ has: page.getByRole('button', { name: new RegExp(meal) }) })

const store = (page: Page, title: string) =>
  page.locator('section').filter({ has: page.getByRole('heading', { name: title, exact: true }) })

function todayIso(): string {
  const date = new Date()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  return `${date.getFullYear()}-${month}-${String(date.getDate()).padStart(2, '0')}`
}

// Lo caliente no se presupuesta por encima de 2 ni subiendo la tabla: si un flujo diario necesita más,
// es un incumplimiento a corregir, no una cifra a retocar.
test('el presupuesto de lo caliente no pasa de dos toques', () => {
  for (const flow of ['cambiarComidaHoy', 'confirmarTalCual', 'saltada', 'verFicha', 'fueraDeCasa', 'marcarComprado'] as const) {
    expect(BUDGET[flow], `el presupuesto caliente «${flow}» pasa de 2`).toBeLessThanOrEqual(2)
  }
  for (const [flow, taps] of Object.entries(BUDGET)) {
    expect(Number.isInteger(taps) && taps >= 1, `el presupuesto «${flow}» no es un entero positivo`).toBe(true)
  }
})

// Preparación común (no cuenta): casa, catálogo, perfil con medida y la dieta de ejemplo desde el lunes,
// a hora fija (las 08:30 de hoy, con el desayuno de «Ahora») para no depender de cuándo corra el test.
// El recorrido de Hoy adelanta esa hora para que cada comida sea la de «Ahora» en su flujo.
async function setup(page: Page, testInfo: { project: { name: string } }, prefix: string) {
  const stamp = `${testInfo.project.name}-${Date.now()}`
  await page.clock.setFixedTime(new Date(`${todayIso()}T08:30:00`))
  // En Compra, todas las tiendas abiertas de partida, como quedan tras desplegarlas una vez (se recuerda).
  await page.addInitScript(() => {
    if (sessionStorage.getItem('app:shopping:foldedStores') === null) sessionStorage.setItem('app:shopping:foldedStores', '[]')
  })
  // Preparación (no cuenta): casa, catálogo, perfil con medida y la dieta de ejemplo desde el lunes.
  await signUp(page, `${prefix}+${stamp}@test.local`)
  await createHousehold(page, 'Casa de Daniel', 'Daniel')
  await page.getByRole('link', { name: 'Más' }).click()
  await page.getByRole('link', { name: 'Alimentos' }).click()
  await page.getByRole('button', { name: 'Cargar alimentos y platos' }).click()
  await expect(page.getByText('Pechuga de pollo')).toBeVisible()
  await page.goto('/mas')
  await page.getByRole('link', { name: 'Perfil de Daniel' }).click()
  await page.getByRole('button', { name: 'Hombre' }).click()
  await page.getByRole('button', { name: 'Perder grasa' }).click()
  await page.getByLabel('Nacimiento').fill('1990-05-10')
  await page.getByLabel('Altura (cm)').fill('178')
  await page.getByRole('button', { name: 'Guardar perfil' }).click()
  await expect(page.getByText('Perfil guardado.')).toBeVisible()
  await addMeasurementFromProfile(page, '83', '22')
  await importDietStartingToday(page, currentMonday())

}

test('presupuesto de toques en Hoy y Plan', async ({ page }, testInfo) => {
  test.setTimeout(90_000)
  let flow = 'preparación'
  try {
  await setup(page, testInfo, 'toques-hoy')
  let taps = new Taps()
  flow = 'Hoy · Cambiar la comida de «Ahora» (el desayuno, desplegado) por otra de las marcadas.'
  // Hoy · Cambiar la comida de «Ahora» (el desayuno, desplegado) por otra de las marcadas.
  await page.goto('/')
  const breakfast = mealCard(page, 'Desayuno')
  await expect(breakfast.getByRole('button', { name: 'Cambiar desayuno' })).toBeVisible()
  await taps.tap(breakfast.getByRole('button', { name: 'Cambiar desayuno' }))
  const chosen = breakfast.getByRole('group', { name: 'Desayuno de hoy' }).locator('button[aria-pressed="false"]').first()
  await taps.tap(chosen)
  // Al guardar se cierra la lista de opciones (y el día se recarga: la tarjeta puede plegarse con ella).
  await expect(breakfast.getByRole('group', { name: 'Desayuno de hoy' })).toHaveCount(0)
  taps.within('cambiarComidaHoy')

  flow = 'Hoy · Confirmar tal cual la comida de «Ahora» (al reabrir Hoy vuelve a nacer desplegada).'
  // Hoy · Confirmar tal cual la comida de «Ahora» (al reabrir Hoy vuelve a nacer desplegada).
  await page.goto('/')
  await expect(mealCard(page, 'Desayuno').getByRole('link', { name: /^H(e|emos) comido esto$/ })).toBeVisible()
  taps = new Taps()
  await taps.tap(mealCard(page, 'Desayuno').getByRole('link', { name: /^H(e|emos) comido esto$/ }))
  await taps.tap(page.getByRole('button', { name: /^(Confirmar|Guardar)$/ }))
  await expect(page).toHaveURL(/\/(\?dia=[\d-]+)?$/)
  await expect(mealCard(page, 'Desayuno').getByRole('link', { name: /^H(e|emos) comido esto$/ })).toHaveCount(0)
  taps.within('confirmarTalCual')

  flow = 'Hoy · Saltarse la siguiente comida pendiente (la media mañana pasa a ser «Ahora» al reabrir Hoy).'
  // Hoy · Saltarse la siguiente comida pendiente (a las 11:30 la media mañana es la de «Ahora»).
  await page.clock.setFixedTime(new Date(`${todayIso()}T11:30:00`))
  await page.goto('/')
  const midMorning = mealCard(page, 'Media mañana')
  await expect(midMorning.getByRole('button', { name: 'Saltada', exact: true })).toBeVisible()
  taps = new Taps()
  await taps.tap(midMorning.getByRole('button', { name: 'Saltada', exact: true }))
  await expect(page.getByText(/Apuntado que (te has|os habéis) saltado/)).toBeVisible()
  taps.within('saltada')

  flow = 'Hoy · Ver la ficha de cocina de la comida de «Ahora» (el almuerzo).'
  // Hoy · Ver la ficha de cocina de la comida de «Ahora» (a las 15:00, el almuerzo).
  await page.clock.setFixedTime(new Date(`${todayIso()}T15:00:00`))
  await page.goto('/')
  const lunch = mealCard(page, 'Almuerzo')
  await expect(lunch.getByRole('link', { name: 'Ver ficha' })).toBeVisible()
  taps = new Taps()
  await taps.tap(lunch.getByRole('link', { name: 'Ver ficha' }))
  await expect(page).toHaveURL(/\/ficha\//)
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
  taps.within('verFicha')

  flow = 'Hoy · Marcar fuera de casa la comida de «Ahora».'
  // Hoy · Marcar fuera de casa la comida de «Ahora».
  await page.goto('/')
  taps = new Taps()
  await taps.tap(mealCard(page, 'Almuerzo').getByRole('link', { name: 'Fuera', exact: true }))
  await taps.tap(page.getByRole('button', { name: /^(Confirmar|Guardar)$/ }))
  await expect(page).toHaveURL(/\/(\?dia=[\d-]+)?$/)
  taps.within('fueraDeCasa')

  flow = 'Plan · Cambiar la opción de un día.'
  // Plan · Cambiar la opción de un día.
  await page.goto('/plan')
  taps = new Taps()
  await taps.tap(page.getByRole('button', { name: /^Lunes/ }))
  const mondayLunch = page.getByRole('group', { name: /^Almuerzo del Lunes/ }).getByRole('radio', { name: /^Pollo al curry con arroz/ })
  await taps.check(mondayLunch)
  await expect(mondayLunch).toBeChecked()
  taps.within('cambiarOpcionPlan')

  flow = 'Plan · Marcar a una persona fuera en una comida de otro día.'
  // Plan · Marcar a una persona fuera en una comida de otro día.
  taps = new Taps()
  await taps.tap(page.getByRole('button', { name: /^Miércoles/ }))
  const wednesdayDinner = page
    .locator('[data-slot=card]')
    .filter({ has: page.getByRole('heading', { name: 'Cena', exact: true }) })
  await taps.tap(wednesdayDinner.getByRole('button', { name: /(en casa|fuera)$/i }))
  await taps.check(wednesdayDinner.getByRole('checkbox', { name: 'Daniel fuera' }))
  await expect(wednesdayDinner.getByRole('button', { name: /(en casa|fuera)$/i })).toHaveText('Daniel fuera')
  taps.within('marcarFueraPlan')

  } catch (error) {
    // Diagnóstico temporal: anotación visible en la página pública de la corrida de CI.
    writeSync(1, `\n::error title=tap-budget::${flow} :: ${String(error).split('\n').slice(0, 3).join(' | ')}\n`)
    throw error
  }
})

test('presupuesto de toques en Compra y Stock', async ({ page }, testInfo) => {
  test.setTimeout(90_000)
  let flow = 'preparación'
  try {
  await setup(page, testInfo, 'toques-compra')
  let taps = new Taps()
  flow = 'Compra · Marcar comprado.'
  // Compra · Marcar comprado.
  await page.goto(`/compra?semana=${currentMonday()}&alcance=semana`)
  await expect(page.getByRole('heading', { name: 'Carnicería', exact: true })).toBeVisible()
  taps = new Taps()
  await taps.tap(store(page, 'Carnicería').getByRole('checkbox').first())
  await expect(page.getByRole('button', { name: 'Comprado (1)' })).toBeVisible()
  taps.within('marcarComprado')

  flow = 'Compra · Desmarcar lo comprado (el grupo «Comprado» nace plegado al cargar).'
  // Compra · Desmarcar lo comprado (el grupo «Comprado» nace plegado al cargar).
  await page.goto(`/compra?semana=${currentMonday()}&alcance=semana`)
  taps = new Taps()
  // El grupo nace plegado al cargar; si la visita anterior lo dejó abierto, ese toque se ahorra.
  const boughtToggle = page.getByRole('button', { name: 'Comprado (1)' })
  if ((await boughtToggle.getAttribute('aria-expanded')) === 'false') await taps.tap(boughtToggle)
  const boughtGroup = page.locator('section').filter({ has: page.getByRole('heading', { name: /^Comprado \(\d+\)$/ }) })
  await taps.tap(boughtGroup.getByRole('checkbox').first())
  await expect(page.getByRole('button', { name: /^Comprado \(\d+\)$/ })).toHaveCount(0)
  taps.within('desmarcarComprado')

  flow = 'Compra · Añadir un extra a mano.'
  // Compra · Añadir un extra a mano.
  await page.goto(`/compra?semana=${currentMonday()}&alcance=semana`)
  taps = new Taps()
  await taps.tap(page.getByRole('button', { name: 'Añadir a la lista', exact: true }))
  const sheet = page.getByRole('dialog')
  await taps.fill(sheet.getByRole('searchbox', { name: 'Buscar' }), 'Naranja')
  await taps.tap(sheet.getByRole('button', { name: 'Elegir Naranja', exact: true }))
  await taps.tap(sheet.getByRole('button', { name: 'Añadir a la lista', exact: true }))
  await expect(page.getByText(/«Naranja · .+» está en la lista\./)).toBeVisible()
  await taps.tap(sheet.getByRole('button', { name: 'Cerrar' }))
  await expect(page.getByRole('checkbox', { name: /Naranja/ })).toBeVisible()
  taps.within('anadirExtraCompra')

  flow = 'Stock · Añadir un alimento a mano.'
  // Stock · Añadir un alimento a mano.
  await page.goto('/stock')
  taps = new Taps()
  await taps.tap(page.getByRole('link', { name: 'Añadir al stock' }))
  await taps.tap(page.locator('[data-search-select-trigger]').and(page.getByLabel('Alimento', { exact: true })))
  const foodSheet = page.getByRole('dialog', { name: 'Alimento', exact: true })
  await taps.fill(foodSheet.getByLabel('Buscar'), 'Pechuga de pollo')
  await taps.tap(foodSheet.getByRole('button', { name: 'Pechuga de pollo', exact: true }))
  await expect(foodSheet).toBeHidden()
  await taps.fill(page.getByLabel('Cantidad'), '500')
  await taps.tap(page.getByRole('button', { name: 'Añadir', exact: true }))
  await expect(page.getByRole('link', { name: /Pechuga de pollo/ }).getByText('500 g')).toBeVisible()
  taps.within('anadirAlStock')

  flow = 'Stock · Usar una cantidad de un alimento.'
  // Stock · Usar una cantidad de un alimento.
  await page.goto('/stock')
  taps = new Taps()
  await taps.tap(page.getByRole('link', { name: /Pechuga de pollo/ }).first())
  await taps.fill(page.getByLabel('Usar (g)'), '50')
  await taps.tap(page.getByRole('button', { name: 'Usar', exact: true }))
  await expect(page.getByText('Usados 50 g de pechuga de pollo.')).toBeVisible()
  taps.within('usarDelStock')

  flow = 'Stock · Repasar el stock y guardar un ajuste.'
  // Stock · Repasar el stock y guardar un ajuste.
  await page.goto('/stock')
  taps = new Taps()
  await taps.tap(page.getByRole('link', { name: 'Repasar el stock' }))
  await expect(page.getByRole('heading', { name: 'Repasar el stock', level: 1 })).toBeVisible()
  await taps.tap(page.locator('li').filter({ hasText: 'Pechuga de pollo' }).getByRole('button', { name: /^Quitar 50 g/ }))
  await taps.tap(page.getByRole('button', { name: 'Guardar 1 cambio' }))
  await expect(page.getByText('Guardado.')).toBeVisible()
  taps.within('repasarStock')

  } catch (error) {
    // Diagnóstico temporal: anotación visible en la página pública de la corrida de CI.
    writeSync(1, `\n::error title=tap-budget::${flow} :: ${String(error).split('\n').slice(0, 3).join(' | ')}\n`)
    throw error
  }
})

test('presupuesto de toques en Más', async ({ page }, testInfo) => {
  test.setTimeout(90_000)
  let flow = 'preparación'
  try {
  await setup(page, testInfo, 'toques-mas')
  let taps = new Taps()
  flow = 'Más · Apuntar el peso de hoy.'
  // Más · Apuntar el peso de hoy.
  await page.goto('/mas')
  taps = new Taps()
  await taps.tap(page.getByRole('link', { name: 'Progreso de Daniel' }))
  await taps.tap(page.getByRole('button', { name: 'Apuntar peso de hoy' }))
  await taps.fill(page.getByLabel('Peso de hoy (kg)'), '82,5')
  await taps.tap(page.getByRole('button', { name: 'Guardar', exact: true }))
  await expect(page.getByRole('button', { name: 'Apuntar peso de hoy' })).toBeVisible()
  taps.within('apuntarPeso')

  flow = 'Más · Guardar el perfil.'
  // Más · Guardar el perfil.
  await page.goto('/mas')
  taps = new Taps()
  await taps.tap(page.getByRole('link', { name: 'Perfil de Daniel' }))
  await taps.tap(page.getByRole('button', { name: 'Guardar perfil' }))
  await expect(page.getByText('Perfil guardado.')).toBeVisible()
  taps.within('guardarPerfil')

  flow = 'Más · Editar un alimento del catálogo y guardar.'
  // Más · Editar un alimento del catálogo y guardar.
  await page.goto('/mas')
  taps = new Taps()
  await taps.tap(page.getByRole('link', { name: 'Alimentos' }))
  await taps.fill(page.getByLabel('Buscar'), 'pechuga')
  await taps.tap(page.getByRole('link', { name: /Pechuga de pollo/ }).first())
  await taps.tap(page.getByRole('button', { name: 'Guardar', exact: true }))
  await expect(page.getByRole('heading', { name: 'Alimentos' })).toBeVisible()
  taps.within('editarAlimento')

  flow = 'Más · Llegar a Dietas.'
  // Más · Llegar a Dietas.
  await page.goto('/mas')
  taps = new Taps()
  await taps.tap(page.getByRole('link', { name: 'Dietas' }))
  await expect(page.getByRole('heading', { name: 'Dietas', level: 1 })).toBeVisible()
  taps.within('llegarADietas')

  flow = 'Más · Llegar a Avisos (tras el desplegable «Ajustes»).'
  // Más · Llegar a Avisos (tras el desplegable «Ajustes»).
  await page.goto('/mas')
  taps = new Taps()
  await taps.tap(page.getByText('Ajustes'))
  await taps.tap(page.getByRole('link', { name: 'Avisos' }))
  await expect(page.getByRole('heading', { name: 'Avisos', level: 1 })).toBeVisible()
  taps.within('llegarAAvisos')
  } catch (error) {
    writeSync(1, `\n::error title=tap-budget::${flow} :: ${String(error).split('\n').slice(0, 3).join(' | ')}\n`)
    throw error
  }
})
