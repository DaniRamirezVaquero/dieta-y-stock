import { expect, test, type Page } from '@playwright/test'
import { addMeasurementFromProfile, createHousehold, currentMonday, importDietStartingToday, signUp, pickOption, createManualProfile, startProfile } from './helpers.js'

// Si se define, el test deja capturas de Compra (claro y oscuro).
const SHOTS_DIR = process.env.SHOTS_DIR
const DAYS_PER_WEEK = 7

const store = (page: Page, title: string) =>
  page.locator('section').filter({ has: page.getByRole('heading', { name: title, exact: true }) })

// De entrada solo Mercadona está abierta (el resto se recuerda plegado en sessionStorage): estos tests recorren
// todas las tiendas, así que las abren de partida, sin pisar lo que luego haga cada test.
const openAllStores = (page: Page) =>
  page.addInitScript(() => {
    if (sessionStorage.getItem('app:shopping:foldedStores') === null) sessionStorage.setItem('app:shopping:foldedStores', '[]')
  })

async function takeShots(page: Page, name: string, scheme: string) {
  if (!SHOTS_DIR) return
  await page.setViewportSize({ width: 390, height: 844 })
  await page.screenshot({ path: `${SHOTS_DIR}/${name}-${scheme}.png`, fullPage: true })
}

// Nombre de la primera fila de una tienda (lo que hay en la lista depende de la dieta y del día).
const firstRowName = (page: Page, title: string, index = 0) =>
  store(page, title)
    .getByRole('checkbox')
    .nth(index)
    .evaluate((input) => input.closest('li')?.querySelector('.font-\\[650\\]')?.textContent ?? '')

// Las acciones están tapadas por la fila hasta deslizar; al llegar con el foco, la fila se abre sola.
async function openAdjust(page: Page, name: string) {
  const adjust = page.getByRole('button', { name: `Ajustar ${name}`, exact: true })
  await adjust.focus()
  await adjust.click()
}

// Desliza la fila hacia la izquierda con el dedo: eventos táctiles de verdad (con el ratón no se ve lo que hace el
// navegador con el gesto).
async function swipeLeft(page: Page, name: string) {
  const front = page.locator('[data-swipe-front]').filter({ has: page.getByTitle(name, { exact: true }) })
  await front.scrollIntoViewIfNeeded()
  const box = await front.getByTitle(name, { exact: true }).boundingBox()
  if (!box) throw new Error(`La fila de ${name} no está a la vista`)
  const [x, y] = [box.x + box.width / 2, box.y + box.height / 2]
  const cdp = await page.context().newCDPSession(page)
  const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', dx = 0) =>
    cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x: x + dx, y }] })
  await touch('touchStart')
  for (let step = 1; step <= 8; step++) await touch('touchMove', -step * 18)
  await touch('touchEnd')
  await cdp.detach()
}

// Lo marcado se cuenta en el grupo «Comprado (N)»; sin nada marcado, el grupo no sale.
const progress = async (page: Page, done: number) => {
  if (done === 0) await expect(page.getByRole('button', { name: /^Comprado \(\d+\)$/ })).toHaveCount(0)
  else await expect(page.getByRole('button', { name: `Comprado (${done})` })).toBeVisible()
}

// Las filas marcadas viven en el grupo «Comprado», plegado al cargar.
// La casilla y el contador cambian antes de que el servidor conteste: antes de recargar o irse a Stock
// hay que esperar a que la compra (o su deshacer) esté guardada.
async function andSaved(page: Page, rpc: 'add_stock' | 'undo_purchase', act: () => Promise<void>) {
  const saved = page.waitForResponse((response) => response.url().includes(`/rpc/${rpc}`) && response.ok())
  await act()
  await saved
}

const boughtGroup = (page: Page) => page.locator('section').filter({ has: page.getByRole('heading', { name: /^Comprado \(\d+\)$/ }) })
async function openBought(page: Page) {
  const toggle = page.getByRole('button', { name: /^Comprado \(\d+\)$/ })
  if ((await toggle.getAttribute('aria-expanded')) === 'false') await toggle.click()
}

function previousMonday(): string {
  const date = new Date(`${currentMonday()}T12:00:00`)
  date.setDate(date.getDate() - DAYS_PER_WEEK)
  const month = String(date.getMonth() + 1).padStart(2, '0')
  return `${date.getFullYear()}-${month}-${String(date.getDate()).padStart(2, '0')}`
}

async function addMeasurementAndProfile(page: Page) {
  await page.goto('/mas')
  await page.getByRole('link', { name: 'Perfil de Daniel' }).click()
  await startProfile(page)
  await page.getByRole('button', { name: 'Hombre' }).click()
  await page.getByRole('button', { name: 'Perder grasa' }).click()
  await page.getByLabel('Nacimiento').fill('1990-05-10')
  await page.getByLabel('Altura (cm)').fill('178')
  await createManualProfile(page)
  await addMeasurementFromProfile(page, '83', '22')
}

test('compra: lista por tienda, marcar, recargar, desmarcar, compra tocada y editor', async ({ page }, testInfo) => {
  await openAllStores(page)
  const stamp = `${testInfo.project.name}-${Date.now()}`
  const scheme = testInfo.project.name.includes('dark') ? 'dark' : 'light'
  await signUp(page, `compra+${stamp}@test.local`)
  await createHousehold(page, 'Casa de Daniel', 'Daniel')

  await page.getByRole('link', { name: 'Más' }).click()
  await page.getByRole('link', { name: 'Alimentos' }).click()
  await page.getByRole('button', { name: 'Cargar alimentos y platos' }).click()
  await expect(page.getByText('Pechuga de pollo')).toBeVisible()
  await importDietStartingToday(page, currentMonday())

  // 1. Sin medidas: el aviso dice que las raciones principales no están
  await page.goto(`/compra?semana=${currentMonday()}`)
  await expect(page.getByRole('heading', { name: 'Compra', level: 1 })).toBeVisible()
  await expect(page.getByText(/no tiene medidas/)).toBeVisible()
  await takeShots(page, 'compra-sin-medidas', scheme)

  await addMeasurementAndProfile(page)

  // 2. La lista por tiendas, sin nada marcado
  await page.getByRole('navigation').getByRole('link', { name: 'Compra', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Carnicería', exact: true })).toBeVisible()
  await expect(page.getByText(/no tiene medidas/)).toHaveCount(0)
  await progress(page, 0)
  await takeShots(page, 'compra-lista', scheme)
  const bought = await firstRowName(page, 'Carnicería')
  expect(bought).not.toBe('')

  // 3. Marcar una fila: pasa a «Comprado (1)» y sigue marcada (en «Comprado») tras recargar
  // La cantidad abre su editor; el resto de la fila marca, también tocando el nombre.
  const amount = store(page, 'Carnicería').getByRole('button', { name: /^Cambiar la cantidad de/ }).first()
  await amount.click()
  await expect(amount).toHaveAttribute('aria-expanded', 'true')
  await page.keyboard.press('Escape')
  await expect(amount).toHaveAttribute('aria-expanded', 'false')
  await andSaved(page, 'add_stock', () => store(page, 'Carnicería').locator('[data-row-tap] span[title]').first().click())
  await progress(page, 1)
  await page.reload()
  await progress(page, 1)
  await openBought(page)
  await expect(boughtGroup(page).getByRole('checkbox').first()).toBeChecked()
  await takeShots(page, 'compra-marcada', scheme)

  // 4. Entra en Stock (nevera, cerrados)
  await page.getByRole('navigation').getByRole('link', { name: 'Stock', exact: true }).click()
  await expect(page.getByText(bought).first()).toBeVisible()

  // 5. Desmarcar deshace la compra
  await page.getByRole('navigation').getByRole('link', { name: 'Compra', exact: true }).click()
  await openBought(page)
  await andSaved(page, 'undo_purchase', () => boughtGroup(page).getByRole('checkbox').first().click())
  await progress(page, 0)
  await page.getByRole('navigation').getByRole('link', { name: 'Stock', exact: true }).click()
  await expect(page.getByText('No hay nada en la nevera.')).toBeVisible()

  // 6. Si la compra se ha tocado en Stock, desmarcar avisa y no borra nada
  await page.getByRole('navigation').getByRole('link', { name: 'Compra', exact: true }).click()
  await andSaved(page, 'add_stock', () => store(page, 'Carnicería').getByRole('checkbox').first().click())
  await progress(page, 1)
  await page.getByRole('navigation').getByRole('link', { name: 'Stock', exact: true }).click()
  await page.getByRole('link', { name: new RegExp(bought) }).first().click()
  // Stock agrupa por alimento (fase 35): con un solo envase sus acciones ya están en la ficha del alimento.
  await page.getByRole('button', { name: 'Corregir' }).click()
  await page.getByRole('button', { name: 'Abierto', exact: true }).click()
  await page.getByRole('button', { name: 'Guardar', exact: true }).click()
  await expect(page.getByText('Abierto hoy').first()).toBeVisible()
  await page.getByRole('navigation').getByRole('link', { name: 'Compra', exact: true }).click()
  await openBought(page)
  await boughtGroup(page).getByRole('checkbox').first().click()
  await expect(page.getByRole('alert')).toContainText('ya se ha tocado')
  await expect(boughtGroup(page).getByRole('checkbox').first()).toBeChecked()
  await expect(page.getByRole('link', { name: 'ajústala en Stock' })).toBeVisible()
  await takeShots(page, 'compra-error-fila', scheme)

  // 6b. El editor de una fila ya comprada ofrece «Comprar más»
  await openAdjust(page, bought)
  await expect(page.getByRole('button', { name: 'Comprar más' })).toBeVisible()
  await takeShots(page, 'compra-editor-marcada', scheme)
  await page.keyboard.press('Escape')
  await expect(page.getByRole('button', { name: 'Comprar más' })).toHaveCount(0)

  // 7. El editor: otro sitio y otra cantidad
  const mercadona = (await store(page, 'Mercadona').count()) > 0 ? 'Mercadona' : 'Frutería'
  const other = await firstRowName(page, mercadona)
  const pendingInStore = await store(page, mercadona).getByRole('checkbox').count()
  // Deslizar descubre las acciones y no marca nada.
  await swipeLeft(page, other)
  await expect(page.getByRole('checkbox', { name: new RegExp(other) })).not.toBeChecked()
  await takeShots(page, 'compra-deslizada', scheme)
  // Un solo toque basta (el navegador se comía el primero tras deslizar).
  await page.getByRole('button', { name: `Ajustar ${other}`, exact: true }).tap()
  await expect(page.getByRole('button', { name: 'Comprado', exact: true })).toBeVisible()
  await takeShots(page, 'compra-editor', scheme)
  await page.getByRole('button', { name: 'Congelador' }).click()
  // Si la fila va «a gusto» el editor abre vacío (issue 305): la cantidad la pone quien compra.
  const editorQuantity = page.getByLabel('Cantidad', { exact: true })
  if ((await editorQuantity.inputValue()) === '') await editorQuantity.fill('500')
  await page.getByRole('button', { name: 'Comprado', exact: true }).click()
  await progress(page, 2)
  // La fila queda marcada en «Comprado» y la tienda baja su recuento (o desaparece si era la última).
  await openBought(page)
  await expect(boughtGroup(page).getByRole('listitem').filter({ hasText: other }).getByRole('checkbox')).toBeChecked()
  if (pendingInStore > 1) await expect(store(page, mercadona).getByText(`faltan ${pendingInStore - 1}`)).toBeVisible()
  else await expect(page.getByRole('heading', { name: mercadona, exact: true })).toHaveCount(0)
  await page.goto('/stock?sitio=freezer')
  await expect(page.getByText(other).first()).toBeVisible()

  // 8. «Ya lo tienes en casa»: lo que ya hay en el stock sale de la lista
  await page.goto(`/compra?semana=${currentMonday()}`)
  const name = await firstRowName(page, mercadona, 1)
  await page.goto('/stock/nuevo')
  await pickOption(page, 'Alimento', name)
  await page.getByLabel('Cantidad').fill('50000')
  await page.getByRole('button', { name: 'Añadir', exact: true }).click()
  await page.goto(`/compra?semana=${currentMonday()}`)
  const covered = page.getByRole('button', { name: /^Ya lo tienes en casa \(\d+\)$/ })
  if ((await covered.getAttribute('aria-expanded')) === 'false') await covered.click()
  await expect(page.getByRole('listitem').filter({ hasText: name }).last()).toBeVisible()
  await takeShots(page, 'compra-en-casa', scheme)

  // 9. Una semana pasada ya no tiene lista
  await page.goto(`/compra?semana=${previousMonday()}`)
  await expect(page.getByText(/La semana del .* ya pasó/)).toBeVisible()
  await takeShots(page, 'compra-semana-pasada', scheme)
})

test('compra de toda la dieta: lo que se compra en su semana sale aparte y se marca', async ({ page }, testInfo) => {
  await openAllStores(page)
  const stamp = `${testInfo.project.name}-${Date.now()}`
  const scheme = testInfo.project.name.includes('dark') ? 'dark' : 'light'
  await signUp(page, `compra-dieta+${stamp}@test.local`)
  await createHousehold(page, 'Casa de Daniel', 'Daniel')

  await page.getByRole('link', { name: 'Más' }).click()
  await page.getByRole('link', { name: 'Alimentos' }).click()
  await page.getByRole('button', { name: 'Cargar alimentos y platos' }).click()
  await expect(page.getByText('Pechuga de pollo')).toBeVisible()
  await importDietStartingToday(page, currentMonday())
  await addMeasurementAndProfile(page)

  // La manzana sale en las dos semanas de la dieta y se compra en su semana.
  await page.goto('/mas/alimentos')
  await page.getByLabel('Buscar').fill('manzana')
  await page.getByRole('link', { name: /Manzana/ }).first().click()
  await page.getByRole('button', { name: 'Conservar', exact: true }).click()
  await page.getByRole('button', { name: 'En su semana' }).click()
  await page.getByRole('button', { name: 'Guardar', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Alimentos' })).toBeVisible()

  // Por defecto, hasta el final de la dieta: aparece el grupo de la semana 2.
  await page.goto(`/compra?semana=${currentMonday()}`)
  const week2 = page.locator('section').filter({ has: page.getByRole('heading', { name: 'Compra de la semana 2' }) })
  await expect(week2).toBeVisible()
  await expect(page.getByRole('button', { name: 'Toda la dieta' })).toHaveAttribute('aria-pressed', 'true')
  await takeShots(page, 'compra-dieta', scheme)

  // Marcar la manzana de la semana 2 la lleva a «Comprado» y deja el grupo principal con la suya.
  await week2.getByRole('checkbox', { name: /Manzana/ }).click()
  await progress(page, 1)
  await expect(page.getByRole('heading', { name: 'Compra de la semana 2' })).toHaveCount(0)
  await page.reload()
  await progress(page, 1)
  await openBought(page)
  await expect(boughtGroup(page).getByRole('checkbox', { name: /Manzana/ })).toBeChecked()

  // «Esta semana» recorta la lista y lo comprado de la semana 2 no cuenta como stock en la semana 1.
  await page.getByRole('button', { name: 'Esta semana', exact: true }).click()
  await expect(page).toHaveURL(/alcance=semana/)
  await expect(page.getByRole('heading', { name: 'Compra de la semana 2' })).toHaveCount(0)
  await takeShots(page, 'compra-esta-semana', scheme)
})

test('compra: «Guardar la compra» mueve los envases y desmarcar sigue funcionando', async ({ page }, testInfo) => {
  await openAllStores(page)
  const stamp = `${testInfo.project.name}-${Date.now()}`
  const scheme = testInfo.project.name.includes('dark') ? 'dark' : 'light'
  await signUp(page, `compra-guardar+${stamp}@test.local`)
  await createHousehold(page, 'Casa de Daniel', 'Daniel')

  await page.getByRole('link', { name: 'Más' }).click()
  await page.getByRole('link', { name: 'Alimentos' }).click()
  await page.getByRole('button', { name: 'Cargar alimentos y platos' }).click()
  await expect(page.getByText('Pechuga de pollo')).toBeVisible()
  await importDietStartingToday(page, currentMonday())
  await addMeasurementAndProfile(page)

  await page.goto(`/compra?semana=${currentMonday()}&alcance=semana`)
  await expect(page.getByRole('link', { name: /Guardar la compra/ })).toHaveCount(0)
  const bought = await firstRowName(page, 'Carnicería')
  await store(page, 'Carnicería').getByRole('checkbox').first().click()
  // Si la propuesta coincide con donde ya está, el botón no sale (solo cuenta lo pendiente), pero la pantalla sigue ahí.
  await page.goto(`/compra/guardar?semana=${currentMonday()}&alcance=semana`)

  await expect(page.getByRole('heading', { name: 'Dónde guardar', level: 1 })).toBeVisible()
  // Lo que ya está en su sitio queda plegado (mejora 68, #310): se despliega para cambiarlo a mano.
  const usual = page.getByRole('button', { name: /ya en su sitio/ })
  // El título sale ya con el esqueleto: se espera al botón del final antes de mirar si hay plegado.
  await expect(page.getByRole('button', { name: /^(Listo|Guardar en su sitio)$/ })).toBeVisible()
  if ((await usual.count()) > 0) await usual.click()
  const line = page.getByRole('group', { name: `Dónde guardar ${bought}` })
  await expect(line).toBeVisible()
  await takeShots(page, 'compra-guardar', scheme)
  await line.getByRole('button', { name: 'Congelador' }).click()
  await page.getByRole('button', { name: 'Guardar en su sitio' }).click()

  await expect(page.getByRole('heading', { name: 'Compra', level: 1 })).toBeVisible()
  await expect(page.getByText('Compra guardada.')).toBeVisible()
  await page.goto('/stock?sitio=freezer')
  await expect(page.getByText(bought).first()).toBeVisible()

  // Guardar en su sitio no impide desmarcar la compra.
  await page.goto(`/compra?semana=${currentMonday()}&alcance=semana`)
  await openBought(page)
  await boughtGroup(page).getByRole('checkbox').first().click()
  await expect(page.getByRole('alert')).toHaveCount(0)
  await page.goto('/stock?sitio=freezer')
  await expect(page.getByText(bought)).toHaveCount(0)
})

test('compra: se añade comida a mano desde el «+», se arrastra y se quita o se compra', async ({ page }, testInfo) => {
  await openAllStores(page)
  const stamp = `${testInfo.project.name}-${Date.now()}`
  const scheme = testInfo.project.name.includes('dark') ? 'dark' : 'light'
  await signUp(page, `compra-extra+${stamp}@test.local`)
  await createHousehold(page, 'Casa de Daniel', 'Daniel')

  await page.getByRole('link', { name: 'Más' }).click()
  await page.getByRole('link', { name: 'Alimentos' }).click()
  await page.getByRole('button', { name: 'Cargar alimentos y platos' }).click()
  await expect(page.getByText('Pechuga de pollo')).toBeVisible()
  await importDietStartingToday(page, currentMonday())
  await addMeasurementAndProfile(page)

  await page.goto(`/compra?semana=${currentMonday()}&alcance=semana`)
  await page.getByRole('button', { name: 'Añadir a la lista', exact: true }).click()
  const sheet = page.getByRole('dialog')

  // Una naranja de 500 g y un perejil «a ojo».
  await sheet.getByRole('searchbox', { name: 'Buscar' }).fill('Naranja')
  await sheet.getByRole('button', { name: 'Elegir Naranja', exact: true }).click()
  await page.getByRole('button', { name: /^Unidad: .*Cambiar unidad$/ }).click()
  await page.getByRole('option', { name: /^Gramos/ }).click()
  await page.getByLabel('Cantidad', { exact: true }).fill('500')
  await takeShots(page, 'compra-mas-comida', scheme)
  await sheet.getByRole('button', { name: 'Añadir a la lista', exact: true }).click()
  await expect(page.getByText(/«Naranja · 500 g» está en la lista\./)).toBeVisible()

  await sheet.getByRole('button', { name: 'Volver al buscador' }).click()
  await sheet.getByRole('searchbox', { name: 'Buscar' }).fill('Perejil')
  await sheet.getByRole('button', { name: 'Elegir Perejil', exact: true }).click()
  await page.getByRole('button', { name: /^Unidad: .*Cambiar unidad$/ }).click()
  await page.getByRole('option', { name: /^A ojo/ }).click()
  await sheet.getByRole('button', { name: 'Añadir a la lista', exact: true }).click()
  await expect(page.getByText(/«Perejil · a ojo» está en la lista\./)).toBeVisible()
  await sheet.getByRole('button', { name: 'Cerrar' }).click()

  const naranja = page.getByRole('checkbox', { name: /Naranja/ }).locator('xpath=ancestor::li')
  const details = page.getByRole('button', { name: 'Detalles de Naranja', exact: true })
  await details.focus()
  await details.click()
  await expect(naranja.getByText('Añadido a mano')).toBeVisible()
  await takeShots(page, 'compra-extra-fila', scheme)

  // Se arrastra: sigue en la lista al recargar.
  await page.reload()
  await expect(page.getByRole('checkbox', { name: /Naranja/ })).toBeVisible()

  // «Quitar lo añadido», en el panel de ajustar, quita solo eso.
  await openAdjust(page, 'Naranja')
  await page.getByRole('button', { name: 'Quitar lo añadido de Naranja' }).click()
  await expect(page.getByRole('checkbox', { name: /Naranja/ })).toHaveCount(0)

  // Comprar el perejil (su extra se borra al comprar): como el plan no lo pide, sale de la lista.
  // Va «a ojo», así que marcarlo pide la cantidad en vez de inventar gramos (issue 305).
  await page.getByRole('checkbox', { name: /Perejil/ }).click()
  await expect(page.getByLabel('Cantidad', { exact: true })).toHaveValue('')
  await page.getByLabel('Cantidad', { exact: true }).fill('50')
  await page.getByRole('button', { name: 'Comprado', exact: true }).click()
  // La fila se queda en su sitio hasta que la compra está guardada y el stock recargado, y entonces baja a
  // «Comprado», que está plegado. Esperar a verla marcada era una carrera; esperar a que se vaya, no, y además
  // garantiza que la recarga de abajo no aborta la compra.
  await expect(page.getByRole('checkbox', { name: /Perejil/ })).toHaveCount(0)
  await page.reload()
  await expect(page.getByRole('heading', { name: 'Compra', exact: true })).toBeVisible()
  await expect(page.getByRole('checkbox').first()).toBeVisible()
  await expect(page.getByRole('checkbox', { name: /Perejil/ })).toHaveCount(0)
})

test('compra: se busca un producto de Mercadona que no tienes, se guarda la ficha y se añade a la lista', async ({ page }, testInfo) => {
  const stamp = `${testInfo.project.name}-${Date.now()}`
  // Open Food Facts no se llama de verdad: respuesta fija (con CORS, porque la app llama desde otro origen).
  await page.route('**/world.openfoodfacts.org/**', (route) =>
    route.fulfill({
      status: 200,
      headers: { 'access-control-allow-origin': '*' },
      json: { status: 1, product: { nutriments: { 'energy-kcal_100g': 110, proteins_100g: 23, carbohydrates_100g: 0, fat_100g: 2 } } },
    }),
  )
  await openAllStores(page)
  await signUp(page, `compra-producto+${stamp}@test.local`)
  await createHousehold(page, 'Casa de Daniel', 'Daniel')
  await page.getByRole('link', { name: 'Más' }).click()
  await page.getByRole('link', { name: 'Alimentos' }).click()
  await page.getByRole('button', { name: 'Cargar alimentos y platos' }).click()
  await expect(page.getByText('Pechuga de pollo')).toBeVisible()
  await importDietStartingToday(page, currentMonday())

  await page.goto(`/compra?semana=${currentMonday()}&alcance=semana`)
  await page.getByRole('button', { name: 'Añadir a la lista', exact: true }).click()
  const sheet = page.getByRole('dialog')
  await sheet.getByRole('searchbox', { name: 'Buscar' }).fill('filetes pechuga')
  await sheet.getByRole('button', { name: /^Filetes pechuga de pollo, / }).click()
  await sheet.getByRole('button', { name: 'Es un alimento' }).click()

  // La ficha llega rellena con el producto y sus macros; hasta guardar no se crea nada.
  await expect(page.getByRole('heading', { name: 'Nuevo alimento' })).toBeVisible()
  await expect(page.getByLabel('Kcal')).toHaveValue('110')
  // La cantidad se pide en la misma ficha (#147) y al guardar queda apuntado.
  await expect(page.getByText('Cantidad para la compra')).toBeVisible()
  await page.getByRole('button', { name: 'Guardar y añadir' }).click()

  await expect(page.getByText(/«Filetes pechuga de pollo · .+» está en la lista\./)).toBeVisible()
  await page.getByRole('dialog').getByRole('button', { name: 'Cerrar' }).click()
  await expect(page.getByRole('checkbox', { name: /Filetes pechuga de pollo/ })).toBeVisible()
})

test('compra: un producto de casa de Mercadona (papel higiénico) se busca y se añade a la lista', async ({ page }, testInfo) => {
  const stamp = `${testInfo.project.name}-${Date.now()}`
  await openAllStores(page)
  await signUp(page, `compra-casa+${stamp}@test.local`)
  await createHousehold(page, 'Casa de Daniel', 'Daniel')

  await page.goto(`/compra?semana=${currentMonday()}&alcance=semana`)
  await page.getByRole('button', { name: 'Añadir a la lista', exact: true }).click()
  const sheet = page.getByRole('dialog')
  // El buscador de la lista incluye casa: el papel higiénico del seed sale como producto de Mercadona.
  await sheet.getByRole('searchbox', { name: 'Buscar' }).fill('papel higiénico')
  await sheet.getByRole('button', { name: /^Papel higiénico doble rollo, / }).click()
  await expect(sheet.getByText('Producto de casa', { exact: true })).toBeVisible()
  await sheet.getByRole('button', { name: 'Añadir a la lista', exact: true }).click()
  await expect(page.getByText(/«Papel higiénico doble rollo» está en la lista\./)).toBeVisible()
  await sheet.getByRole('button', { name: 'Cerrar' }).click()

  // Queda en la lista, agrupado en su pasillo de casa.
  await expect(page.getByRole('checkbox', { name: /Papel higiénico doble rollo/ })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Cuidado del hogar', exact: true })).toBeVisible()
})
