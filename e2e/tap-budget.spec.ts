import { expect, test, type Locator, type Page } from '@playwright/test'
import { addMeasurementFromProfile, createHousehold, currentMonday, importDietStartingToday, signUp, createManualProfile, startProfile } from './helpers.js'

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
// La revisión completa de la app que pide la issue encontró tres flujos que pasaban de su presupuesto:
// confirmar o cambiar una comida que no es la de «Ahora» en Hoy (#124), deshacer una confirmación (#125) y
// trasladar o abrir un envase en Stock (#126). Ya están corregidos y en la tabla.
const BUDGET = {
  // Hoy: lo diario, en la comida de «Ahora» (la que nace desplegada).
  cambiarComidaHoy: 2, // «Cambiar desayuno» + la opción elegida
  confirmarTalCual: 2, // «He/Hemos comido esto» + «Confirmar»
  saltada: 1, // «Saltada», con «Deshacer» en el aviso
  verFicha: 1, // «Ver ficha»
  deshacer: 2, // «⋯» de la comida confirmada + «Deshacer», sin pregunta
  fueraDeCasa: 2, // «Fuera» + «Guardar»
  // Hoy: lo mismo en una comida que no es la de «Ahora», desde su tarjeta plegada y sin desplegarla.
  cambiarComidaPlegada: 2, // «Cambiar» + la opción elegida
  confirmarPlegada: 2, // «Comido» + «Confirmar»
  fueraPlegada: 2, // «Fuera» + «Guardar»
  saltadaPlegada: 1, // «Saltada», con «Deshacer» en el aviso
  // Plan: lo semanal.
  cambiarOpcionPlan: 2, // el día + la opción
  marcarFueraPlan: 3, // el día + el «⋯» de la comida + «<nombre> fuera»
  // Compra: marcar es lo caliente; el resto, semanal. La tienda va abierta, como queda tras desplegarla una
  // vez (se recuerda entre visitas; en la primera visita solo Mercadona nace abierta).
  marcarComprado: 1, // la casilla de la fila
  desmarcarComprado: 2, // desplegar «Comprado (N)» + la casilla
  anadirExtraCompra: 5, // «+» + buscar + elegir + «Añadir a la lista» + «Cerrar» (la hoja queda para añadir más)
  // Stock: lo semanal tras la compra.
  anadirAlStock: 6, // «Añadir al stock» + abrir el selector + buscar + elegir + la cantidad + «Añadir»
  usarDelStock: 4, // el alimento + «Usar» + la cantidad + «Usar 50 g» (#362: las acciones van tras su botón)
  repasarStock: 4, // «⋯» + «Repasar» + el ajuste de una fila + «Guardar 1 cambio» (#362)
  trasladarEnvase: 3, // el alimento + «Mover» + el sitio de destino (con un solo envase, #362)
  abrirEnvase: 4, // el alimento + «Corregir» + «Abierto» + «Guardar» (#362)
  // Más: llegar y guardar, sin confirmaciones redundantes.
  apuntarPeso: 4, // «Progreso» + «Corregir peso de hoy» + el peso + «Guardar»
  guardarPerfil: 3, // «Perfil» + el grupo + «Guardar»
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
  for (const flow of ['cambiarComidaHoy', 'confirmarTalCual', 'saltada', 'verFicha', 'deshacer', 'fueraDeCasa', 'cambiarComidaPlegada', 'confirmarPlegada', 'fueraPlegada', 'saltadaPlegada', 'marcarComprado'] as const) {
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
  await page.getByRole('link', { name: 'Más', exact: true }).click()
  await page.getByRole('link', { name: 'Alimentos' }).click()
  await page.getByRole('button', { name: 'Cargar alimentos y platos' }).click()
  await expect(page.getByText('Pechuga de pollo')).toBeVisible()
  await page.goto('/mas')
  await page.getByRole('link', { name: 'Perfil de Daniel' }).click()
  await startProfile(page)
  await page.getByRole('button', { name: 'Hombre' }).click()
  await page.getByRole('button', { name: 'Perder grasa' }).click()
  await page.getByLabel('Nacimiento').fill('1990-05-10')
  await page.getByLabel('Altura (cm)').fill('178')
  await createManualProfile(page)
  await addMeasurementFromProfile(page, '83', '22')
  await importDietStartingToday(page, currentMonday())
}

test('presupuesto de toques en Hoy y Plan', async ({ page }, testInfo) => {
  test.setTimeout(90_000)
  await setup(page, testInfo, 'toques-hoy')
  let taps = new Taps()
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

  // Hoy · Confirmar tal cual la comida de «Ahora» (al reabrir Hoy vuelve a nacer desplegada).
  await page.goto('/')
  await expect(mealCard(page, 'Desayuno').getByRole('link', { name: /^H(e|emos) comido esto$/ })).toBeVisible()
  taps = new Taps()
  await taps.tap(mealCard(page, 'Desayuno').getByRole('link', { name: /^H(e|emos) comido esto$/ }))
  await taps.tap(page.getByRole('button', { name: /^(Confirmar|Guardar)$/ }))
  await expect(page).toHaveURL(/\/(\?dia=[\d-]+)?$/)
  await expect(mealCard(page, 'Desayuno').getByRole('link', { name: /^H(e|emos) comido esto$/ })).toHaveCount(0)
  taps.within('confirmarTalCual')

  // Hoy · Deshacer lo recién confirmado, y volver a dejarlo como estaba para el resto del recorrido.
  taps = new Taps()
  await taps.tap(mealCard(page, 'Desayuno').getByRole('button', { name: 'Más acciones de esta comida' }))
  await taps.tap(page.getByRole('menuitem', { name: 'Deshacer' }))
  await expect(page.getByText(/^Confirmación deshecha\./)).toBeVisible()
  taps.within('deshacer')

  // Hoy · Saltarse la siguiente comida pendiente (a las 11:30 la media mañana es la de «Ahora»).
  await page.clock.setFixedTime(new Date(`${todayIso()}T11:30:00`))
  await page.goto('/')
  const midMorning = mealCard(page, 'Media mañana')
  await expect(midMorning.getByRole('button', { name: 'Saltada', exact: true })).toBeVisible()
  taps = new Taps()
  await taps.tap(midMorning.getByRole('button', { name: 'Saltada', exact: true }))
  await expect(page.getByText(/Apuntado que (te has|os habéis) saltado/)).toBeVisible()
  taps.within('saltada')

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

  // Hoy · Marcar fuera de casa la comida de «Ahora».
  await page.goto('/')
  taps = new Taps()
  await taps.tap(mealCard(page, 'Almuerzo').getByRole('link', { name: 'Fuera', exact: true }))
  await taps.tap(page.getByRole('button', { name: /^(Confirmar|Guardar)$/ }))
  await expect(page).toHaveURL(/\/(\?dia=[\d-]+)?$/)
  taps.within('fueraDeCasa')

  // Plan · Cambiar la opción de un día.
  // Dentro de dos semanas (la misma de la dieta): lo pasado o confirmado se ve de solo lectura.
  const later = new Date(`${currentMonday()}T12:00:00Z`)
  later.setUTCDate(later.getUTCDate() + 14)
  await page.goto(`/plan?semana=${later.toISOString().slice(0, 10)}`)
  taps = new Taps()
  await taps.tap(page.getByRole('button', { name: /^Lunes/ }))
  const mondayLunch = page.getByRole('group', { name: /^Almuerzo del Lunes/ }).getByRole('radio', { name: /^Pollo al curry con arroz/ })
  await taps.check(mondayLunch)
  await expect(mondayLunch).toBeChecked()
  taps.within('cambiarOpcionPlan')

  // Plan · Marcar a una persona fuera en una comida de otro día.
  taps = new Taps()
  await taps.tap(page.getByRole('button', { name: /^Miércoles/ }))
  const wednesdayDinner = page
    .locator('[data-slot=card]')
    .filter({ has: page.getByRole('heading', { name: 'Cena', exact: true }) })
  await taps.tap(wednesdayDinner.getByRole('button', { name: /^Más acciones: cena/ }))
  await taps.tap(page.getByRole('menuitem', { name: 'Daniel fuera' }))
  await expect(wednesdayDinner.getByRole('button', { name: /(en casa|fuera)$/i })).toHaveText('Daniel fuera')
  taps.within('marcarFueraPlan')

})

test('presupuesto de toques en Hoy en las comidas que no son la de «Ahora»', async ({ page }, testInfo) => {
  test.setTimeout(90_000)
  await setup(page, testInfo, 'toques-plegada')
  // A las 22:00 la de «Ahora» es la cena: el resto ya se puede confirmar y nace plegado.
  await page.clock.setFixedTime(new Date(`${todayIso()}T22:00:00`))
  await page.goto('/')

  // Cambiar el desayuno por otra de las marcadas.
  const breakfast = mealCard(page, 'Desayuno')
  await expect(breakfast.getByRole('button', { name: /^Desayuno/ })).toHaveAttribute('aria-expanded', 'false')
  let taps = new Taps()
  await taps.tap(breakfast.getByRole('button', { name: 'Cambiar desayuno' }))
  await taps.tap(breakfast.getByRole('group', { name: 'Desayuno de hoy' }).locator('button[aria-pressed="false"]').first())
  await expect(breakfast.getByRole('group', { name: 'Desayuno de hoy' })).toHaveCount(0)
  taps.within('cambiarComidaPlegada')

  // Confirmarlo tal cual.
  await page.goto('/')
  taps = new Taps()
  await taps.tap(mealCard(page, 'Desayuno').getByRole('link', { name: /^H(e|emos) comido esto$/ }))
  await taps.tap(page.getByRole('button', { name: /^(Confirmar|Guardar)$/ }))
  await expect(page).toHaveURL(/\/(\?dia=[\d-]+)?$/)
  await expect(mealCard(page, 'Desayuno').getByRole('link', { name: /^H(e|emos) comido esto$/ })).toHaveCount(0)
  taps.within('confirmarPlegada')

  // Marcar fuera la media mañana.
  taps = new Taps()
  await taps.tap(mealCard(page, 'Media mañana').getByRole('link', { name: 'Fuera', exact: true }))
  await taps.tap(page.getByRole('button', { name: /^(Confirmar|Guardar)$/ }))
  await expect(page).toHaveURL(/\/(\?dia=[\d-]+)?$/)
  await expect(mealCard(page, 'Media mañana').getByRole('link', { name: 'Fuera', exact: true })).toHaveCount(0)
  taps.within('fueraPlegada')

  // Saltarse el almuerzo.
  taps = new Taps()
  await taps.tap(mealCard(page, 'Almuerzo').getByRole('button', { name: 'Saltada', exact: true }))
  await expect(page.getByText(/Apuntado que (te has|os habéis) saltado/)).toBeVisible()
  taps.within('saltadaPlegada')
})

test('presupuesto de toques en Compra y Stock', async ({ page }, testInfo) => {
  test.setTimeout(90_000)
  await setup(page, testInfo, 'toques-compra')
  let taps = new Taps()
  // Compra · Marcar comprado.
  await page.goto(`/compra?semana=${currentMonday()}&alcance=semana`)
  await expect(page.getByRole('heading', { name: 'Carnicería', exact: true })).toBeVisible()
  taps = new Taps()
  await taps.tap(store(page, 'Carnicería').getByRole('checkbox').first())
  await expect(page.getByRole('button', { name: 'Comprado (1)' })).toBeVisible()
  taps.within('marcarComprado')

  // Compra · Desmarcar lo comprado (el grupo «Comprado» nace plegado al cargar).
  await page.goto(`/compra?semana=${currentMonday()}&alcance=semana`)
  taps = new Taps()
  // El grupo nace plegado al cargar; si la visita anterior lo dejó abierto, ese toque se ahorra.
  const boughtToggle = page.getByRole('button', { name: 'Comprado (1)' })
  if ((await boughtToggle.getAttribute('aria-expanded')) === 'false') await taps.tap(boughtToggle)
  const boughtGroup = page.locator('section').filter({ has: page.getByRole('heading', { name: /^Comprado \(\d+\)$/ }) })
  // La fila vuelve a su tienda antes de que el servidor conteste: sin esperar, el siguiente `goto` aborta el
  // «deshacer», el pollo comprado se queda en el stock y más abajo no salen los 500 g que se añaden a mano.
  const undone = page.waitForResponse((response) => response.url().includes('/rpc/undo_purchase') && response.ok())
  await taps.tap(boughtGroup.getByRole('checkbox').first())
  await undone
  await expect(page.getByRole('button', { name: /^Comprado \(\d+\)$/ })).toHaveCount(0)
  taps.within('desmarcarComprado')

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
  // Guardar, navegar a la lista y recargarla son tres esperas distintas (#267): se espera primero a que el
  // guardado haya navegado (como en stock.spec) y después a la fila ya recargada, cada una con su margen.
  await expect(page).toHaveURL(/\/stock\?sitio=fridge/)
  await expect(page.getByRole('link', { name: /Pechuga de pollo/ }).getByText('500 g')).toBeVisible({ timeout: 15_000 })
  taps.within('anadirAlStock')

  // Stock · Marcar abierto el único envase de un alimento.
  await page.goto('/stock')
  taps = new Taps()
  await taps.tap(page.getByRole('link', { name: /Pechuga de pollo/ }).first())
  await taps.tap(page.getByRole('button', { name: 'Corregir' }))
  await taps.tap(page.getByRole('button', { name: 'Abierto', exact: true }))
  await taps.tap(page.getByRole('button', { name: 'Guardar', exact: true }))
  await expect(page.getByText('Pechuga de pollo: guardado.')).toBeVisible()
  taps.within('abrirEnvase')

  // Stock · Trasladarlo a otro sitio.
  await page.goto('/stock')
  taps = new Taps()
  await taps.tap(page.getByRole('link', { name: /Pechuga de pollo/ }).first())
  await taps.tap(page.getByRole('button', { name: 'Mover', exact: true }))
  await taps.tap(page.getByRole('button', { name: 'Mover todo al congelador' }))
  await expect(page.getByText('Pechuga de pollo: ahora en congelador.')).toBeVisible()
  taps.within('trasladarEnvase')
  // Vuelta a la nevera (no cuenta), para que los flujos siguientes partan de lo de siempre.
  await page.getByRole('button', { name: 'Deshacer' }).click()
  await expect(page.getByText('Pechuga de pollo: vuelve a nevera.')).toBeVisible()

  // Stock · Usar una cantidad de un alimento.
  await page.goto('/stock')
  taps = new Taps()
  await taps.tap(page.getByRole('link', { name: /Pechuga de pollo/ }).first())
  await taps.tap(page.getByRole('button', { name: 'Usar', exact: true }))
  await taps.fill(page.getByLabel('Cantidad usada (g)'), '50')
  await taps.tap(page.getByRole('button', { name: 'Usar 50 g' }))
  await expect(page.getByText(/^Usados 50 g de pechuga de pollo\./)).toBeVisible()
  taps.within('usarDelStock')

  // Stock · Repasar el stock y guardar un ajuste.
  await page.goto('/stock')
  taps = new Taps()
  await taps.tap(page.getByRole('button', { name: 'Más acciones de Stock' }))
  await taps.tap(page.getByRole('menuitem', { name: /Repasar/ }))
  await expect(page.getByRole('heading', { name: 'Repasar el stock', level: 1 })).toBeVisible()
  await taps.tap(page.locator('li').filter({ hasText: 'Pechuga de pollo' }).getByRole('button', { name: /^Quitar 50 g/ }))
  await taps.tap(page.getByRole('button', { name: 'Guardar 1 cambio' }))
  await expect(page.getByText('Guardado.')).toBeVisible()
  taps.within('repasarStock')


})

test('presupuesto de toques en Más', async ({ page }, testInfo) => {
  test.setTimeout(90_000)
  await setup(page, testInfo, 'toques-mas')
  let taps = new Taps()
  // Más · Corregir el peso de hoy (el perfil de partida ya lo trae apuntado).
  await page.goto('/mas')
  taps = new Taps()
  await taps.tap(page.getByRole('link', { name: 'Progreso de Daniel' }))
  await taps.tap(page.getByRole('button', { name: 'Corregir peso de hoy' }))
  await taps.fill(page.getByLabel('Peso de hoy (kg)'), '82,5')
  await taps.tap(page.getByRole('button', { name: 'Guardar', exact: true }))
  await expect(page.getByRole('button', { name: 'Corregir peso de hoy' })).toBeVisible()
  taps.within('apuntarPeso')

  // Más · Guardar el perfil.
  await page.goto('/mas')
  taps = new Taps()
  await taps.tap(page.getByRole('link', { name: 'Perfil de Daniel' }))
  await taps.tap(page.getByRole('button', { name: /^Comidas y batido/ }))
  await taps.tap(page.getByRole('button', { name: 'Guardar', exact: true }))
  await expect(page.getByText('Guardado', { exact: true })).toBeVisible()
  taps.within('guardarPerfil')

  // Más · Editar un alimento del catálogo y guardar.
  await page.goto('/mas')
  taps = new Taps()
  await taps.tap(page.getByRole('link', { name: 'Alimentos' }))
  await taps.fill(page.getByLabel('Buscar'), 'pechuga')
  await taps.tap(page.getByRole('link', { name: /Pechuga de pollo/ }).first())
  await taps.tap(page.getByRole('button', { name: 'Guardar', exact: true }))
  await expect(page.getByRole('heading', { name: 'Alimentos' })).toBeVisible()
  taps.within('editarAlimento')

  // Más · Llegar a Dietas.
  await page.goto('/mas')
  taps = new Taps()
  await taps.tap(page.getByRole('link', { name: 'Dietas' }))
  await expect(page.getByRole('heading', { name: 'Dietas', level: 1 })).toBeVisible()
  taps.within('llegarADietas')

  // Más · Llegar a Avisos (tras el desplegable «Ajustes»).
  await page.goto('/mas')
  taps = new Taps()
  await taps.tap(page.getByText('Ajustes'))
  await taps.tap(page.getByRole('link', { name: 'Avisos' }))
  await expect(page.getByRole('heading', { name: 'Avisos', level: 1 })).toBeVisible()
  taps.within('llegarAAvisos')
})
