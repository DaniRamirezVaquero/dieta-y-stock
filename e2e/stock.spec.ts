import { expect, test, type Page } from '@playwright/test'
import { createHousehold, currentMonday, importDietStartingToday, openManualFood, signUp, pickOption } from './helpers.js'

// Si se define, el test deja capturas de Stock, Envase, Añadir y del aviso en «Hoy» (claro y oscuro).
const SHOTS_DIR = process.env.SHOTS_DIR

const section = (page: Page, title: string) =>
  page.locator('section').filter({ has: page.getByRole('heading', { name: title, exact: true }) })

// De la lista de Stock a la ficha del envase: la fila del alimento lleva a su ficha y de ahí se elige el envase.
async function openFirstItem(page: Page, name: RegExp) {
  await page.getByRole('link', { name }).first().click()
  // Con un solo envase su tarjeta, con las cuatro acciones, ya está desplegada.
  await expect(page.getByRole('button', { name: 'Corregir' })).toBeVisible()
}

async function takeShots(page: Page, name: string, scheme: string) {
  if (SHOTS_DIR) await page.screenshot({ path: `${SHOTS_DIR}/${name}-${scheme}.png`, fullPage: true })
}

test('stock: añadir, mover, abrir, ajustar, platos preparados, avisos y desechar', async ({ page }, testInfo) => {
  // Recorrido largo (27-30 s en local): con el límite por defecto de 30 s se acababa el tiempo en el paso que tocara (#200).
  test.setTimeout(90_000)
  const stamp = `${testInfo.project.name}-${Date.now()}`
  const scheme = testInfo.project.name.includes('dark') ? 'dark' : 'light'
  await signUp(page, `stock+${stamp}@test.local`)
  await createHousehold(page, 'Casa de Daniel', 'Daniel')

  await page.getByRole('link', { name: 'Más', exact: true }).click()
  await page.getByRole('link', { name: 'Alimentos' }).click()
  await page.getByRole('button', { name: 'Cargar alimentos y platos' }).click()
  await expect(page.getByText('Pechuga de pollo')).toBeVisible()
  await importDietStartingToday(page, currentMonday())

  // 1. Stock vacío
  await page.getByRole('navigation').getByRole('link', { name: 'Stock', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Stock', level: 1 })).toBeVisible()
  await expect(page.getByText('No hay nada en la nevera.')).toBeVisible()
  await takeShots(page, 'stock-vacio', scheme)

  // 2. Añadir pechuga de pollo: aparece en la lista por alimento
  await page.getByRole('link', { name: 'Añadir al stock' }).click()
  await pickOption(page, 'Alimento', 'Pechuga de pollo')
  await page.getByLabel('Cantidad').fill('500')
  await takeShots(page, 'anadir', scheme)
  await page.getByRole('button', { name: 'Añadir', exact: true }).click()
  await expect(page).toHaveURL(/\/stock\?sitio=fridge/)
  await expect(page.getByRole('link', { name: /Pechuga de pollo/ }).getByText('500 g')).toBeVisible()
  await takeShots(page, 'stock-nevera', scheme)

  // La ficha del alimento
  await page.getByRole('link', { name: /Pechuga de pollo/ }).click()
  await expect(page.getByRole('heading', { name: 'Pechuga de pollo', level: 1 })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Envase', exact: true })).toBeVisible()
  await takeShots(page, 'ficha-alimento', scheme)
  await page.goBack()

  // El buscador encuentra en todos los sitios
  await page.getByRole('searchbox', { name: '¿Tengo…?' }).fill('pollo')
  await expect(page.getByRole('link', { name: /Pechuga de pollo/ })).toBeVisible()
  await takeShots(page, 'stock-buscar', scheme)
  await page.getByRole('searchbox', { name: '¿Tengo…?' }).fill('kiwi')
  await expect(page.getByText('No tienes «kiwi».')).toBeVisible()
  await page.getByRole('button', { name: 'Cancelar' }).click()

  // 3. Mover al congelador y volver a la nevera
  await openFirstItem(page, /Pechuga de pollo/)
  await expect(page.getByRole('heading', { name: 'Pechuga de pollo', level: 1 })).toBeVisible()
  await takeShots(page, 'envase', scheme)
  await page.getByRole('button', { name: 'Mover', exact: true }).click()
  await page.getByRole('button', { name: 'Mover todo al congelador' }).click()
  await expect(page.getByText('En el congelador')).toBeVisible()
  await page.goto('/stock')
  await expect(page.getByText('No hay nada en la nevera.')).toBeVisible()
  await page.getByRole('button', { name: 'Congelador' }).click()
  await openFirstItem(page, /Pechuga de pollo/)
  await page.getByRole('button', { name: 'Mover', exact: true }).click()
  await page.getByRole('button', { name: 'Mover todo a la nevera' }).click()
  await expect(page.getByText('En la nevera')).toBeVisible()

  // 4 y 5. «Corregir»: abierto y lo que queda, con un solo «Guardar»
  await page.getByRole('button', { name: 'Corregir' }).click()
  await page.getByLabel('Quedan (g)').fill('200')
  await page.getByRole('button', { name: 'Abierto', exact: true }).click()
  await page.getByRole('button', { name: 'Guardar', exact: true }).click()
  await expect(page.getByText('Abierto hoy').first()).toBeVisible()
  await expect(page.getByTestId('food-total')).toContainText('200 g')

  // «Usar» una parte: sale de ese envase
  await page.getByRole('button', { name: 'Usar', exact: true }).click()
  await page.getByLabel('Cantidad usada (g)').fill('50')
  await page.getByRole('button', { name: 'Usar 50 g' }).click()
  await expect(page.getByText('Usados 50 g de pechuga de pollo. Quedan 150 g en ese envase.')).toBeVisible()
  await expect(page.getByTestId('food-total')).toContainText('150 g')
  await takeShots(page, 'ficha-usar', scheme)

  // 6. Plato preparado en el congelador
  await page.goto('/stock/nuevo')
  await page.getByRole('button', { name: 'Plato preparado' }).click()
  await pickOption(page, 'Plato', 'Lentejas con verduras y pollo')
  await page.getByLabel('Raciones').fill('3')
  await page.getByRole('button', { name: 'Congelador' }).click()
  await page.getByRole('button', { name: 'Añadir', exact: true }).click()
  await expect(page).toHaveURL(/\/stock\?sitio=freezer/)
  await expect(section(page, 'Platos preparados').getByText('3 rac.')).toBeVisible()

  await takeShots(page, 'stock-congelador', scheme)
  await section(page, 'Platos preparados').getByRole('link', { name: /Lentejas/ }).click()
  await expect(page.getByRole('heading', { name: /Lentejas/, level: 1 })).toBeVisible()
  await expect(page.getByText(/^Hecho el /).first()).toBeVisible()
  await takeShots(page, 'envase-plato', scheme)
  await page.goto('/stock?sitio=pantry')
  await expect(page.getByText('No hay nada en la despensa.')).toBeVisible()
  await takeShots(page, 'stock-vacio-despensa', scheme)
  await page.goto('/stock/nuevo')
  await page.getByRole('button', { name: 'Añadir', exact: true }).click()
  await expect(page.getByRole('alert')).toHaveText('Elige un alimento.')
  await takeShots(page, 'anadir-error', scheme)

  // 7. El aviso de un envase abierto sale en «Hoy» en la comida que lo lleva (el lunes: salmón); el de la ficha lo cubre su test unitario
  // Con el reloj en ese lunes: en un día pasado «Hoy» ya no propone usar lo que hay ahora en casa.
  await page.clock.setFixedTime(new Date(`${currentMonday()}T07:00:00`))
  await page.goto('/stock/nuevo')
  await pickOption(page, 'Alimento', 'Salmón')
  await page.getByLabel('Cantidad').fill('300')
  await page.getByRole('button', { name: 'Nevera' }).click()
  await page.getByRole('checkbox', { name: 'Ya está abierto' }).check()
  await page.getByRole('button', { name: 'Añadir', exact: true }).click()
  await expect(page).toHaveURL(/\/stock\?sitio=fridge/)

  await page.goto(`/?dia=${currentMonday()}&comida=lunch`)
  // Sin días de abierto no es un aviso: solo una nota discreta
  const openSalmon = page.getByRole('link', { name: /Abierto: Salmón/ }).first()
  await expect(openSalmon).toContainText('En la nevera · úsalo antes de abrir otro')
  await takeShots(page, 'hoy-nota-abierto', scheme)

  // Con días de abierto sí avisa, con su fecha límite
  await page.goto('/mas/alimentos')
  await page.getByRole('link', { name: /Salmón/ }).first().click()
  await expect(page.getByRole('heading', { name: 'Editar alimento', level: 1 })).toBeVisible()
  await page.getByRole('button', { name: 'Al abrirlo', exact: true }).click()
  await page.getByRole('checkbox', { name: '¿Caduca una vez abierto?' }).check()
  await page.getByLabel('Días que dura abierto').fill('3')
  await page.getByRole('button', { name: 'Guardar' }).click()
  await expect(page).toHaveURL(/\/mas\/alimentos$/)
  await page.goto(`/?dia=${currentMonday()}&comida=lunch`)
  await expect(openSalmon).toContainText(/último día|Se gasta hoy/i)
  await takeShots(page, 'hoy-aviso', scheme)

  // El plato preparado de la comida avisa en «Hoy» (la ficha exige perfil y la cubre su test unitario)
  await page.goto('/stock/nuevo')
  await page.getByRole('button', { name: 'Plato preparado' }).click()
  await pickOption(page, 'Plato', 'Salmón a la plancha con patatas cocidas')
  await page.getByLabel('Raciones').fill('2')
  await page.getByRole('button', { name: 'Añadir', exact: true }).click()
  await expect(page).toHaveURL(/\/stock\?sitio=fridge/)

  await page.goto(`/?dia=${currentMonday()}&comida=lunch`)
  const prepared = page.getByRole('link', { name: 'Tienes 2 raciones preparadas En la nevera' })
  await expect(prepared.first()).toBeVisible()
  await takeShots(page, 'hoy-aviso-plato', scheme)

  // 8. Tirar, deshacer y volver a tirar
  await page.goto('/stock')
  await openFirstItem(page, /Pechuga de pollo/)
  await page.getByRole('button', { name: 'Tirar', exact: true }).click()
  await page.getByRole('button', { name: 'Tirar 150 g de la nevera' }).click()
  await expect(page.getByText('No queda nada en casa')).toBeVisible()
  await page.getByRole('button', { name: 'Deshacer' }).click()
  await expect(page.getByTestId('food-total')).toContainText('150 g')
  await page.getByRole('button', { name: 'Tirar', exact: true }).click()
  await page.getByRole('button', { name: 'Tirar 150 g de la nevera' }).click()
  await expect(page.getByText('No queda nada en casa')).toBeVisible()
  await page.goto('/stock')
  await expect(page.getByRole('heading', { name: 'Stock', level: 1 })).toBeVisible()
  await expect(page.getByText('Pechuga de pollo')).toHaveCount(0)

  // 9. El formato de compra del alimento
  await page.goto('/mas/alimentos')
  await page.getByRole('link', { name: /Salmón/ }).first().click()
  await expect(page.getByRole('heading', { name: 'Editar alimento', level: 1 })).toBeVisible()
  await page.getByRole('button', { name: 'Compra', exact: true }).click()
  await expect(page.getByLabel('Se compra por')).toBeVisible()
  await takeShots(page, 'alimento-compra', scheme)
})

test('añadir al stock: crear el alimento sin salir conserva lo escrito', async ({ page }, testInfo) => {
  const stamp = `${testInfo.project.name}-${Date.now()}`
  await signUp(page, `stock-crear+${stamp}@test.local`)
  await createHousehold(page, 'Casa de Daniel', 'Daniel')

  await page.goto('/stock/nuevo')
  await page.getByLabel('Cantidad').fill('250')
  await pickOption(page, 'Alimento', 'Crear alimento nuevo…')
  await expect(page.getByRole('heading', { name: 'Nuevo alimento' })).toBeVisible()
  await openManualFood(page, 'Requesón E2E')
  await page.getByLabel('Kcal').fill('98')
  await page.getByLabel('Proteína en gramos').fill('11')
  await page.getByLabel('Hidratos en gramos').fill('3,4')
  await page.getByLabel('Grasa en gramos').fill('4,3')
  await page.getByRole('button', { name: 'Guardar y usar' }).click()

  await expect(page.getByRole('heading', { name: 'Añadir al stock' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Alimento Requesón E2E' })).toHaveCount(1)
  await expect(page.getByLabel('Cantidad')).toHaveValue('250')
  await page.getByRole('button', { name: 'Añadir', exact: true }).click()
  await expect(page).toHaveURL(/\/stock\?sitio=/)
  await expect(page.getByText('Requesón E2E', { exact: true }).last()).toBeVisible()
})

test('revisar la despensa: bajar, «Se acabó» y guardar sin entrar en ninguna ficha', async ({ page }, testInfo) => {
  const stamp = `${testInfo.project.name}-${Date.now()}`
  await signUp(page, `stock-revisar+${stamp}@test.local`)
  await createHousehold(page, 'Casa de Daniel', 'Daniel')
  await page.getByRole('link', { name: 'Más', exact: true }).click()
  await page.getByRole('link', { name: 'Alimentos' }).click()
  await page.getByRole('button', { name: 'Cargar alimentos y platos' }).click()
  await expect(page.getByText('Pechuga de pollo')).toBeVisible()

  for (const [food, grams] of [
    ['Pechuga de pollo', '500'],
    ['Salmón', '300'],
  ]) {
    await page.goto('/stock/nuevo')
    await pickOption(page, 'Alimento', food)
    await page.getByLabel('Cantidad').fill(grams)
    await page.getByRole('button', { name: 'Añadir', exact: true }).click()
    await expect(page).toHaveURL(/\/stock\?sitio=fridge/)
  }

  await page.getByRole('button', { name: 'Más acciones de Stock' }).click()
  await page.getByRole('menuitem', { name: /Repasar/ }).click()
  await expect(page.getByRole('heading', { name: 'Repasar el stock', level: 1 })).toBeVisible()
  const row = (name: string) => page.locator('li').filter({ hasText: name })
  await expect(page.getByRole('button', { name: /^Guardar/ })).toHaveCount(0)

  await row('Pechuga de pollo').getByRole('button', { name: /^Quitar 50 g/ }).click()
  await expect(row('Pechuga de pollo').getByText('antes 500 g', { exact: true })).toBeVisible()
  await row('Salmón').getByRole('button', { name: 'Se acabó' }).click()
  await expect(row('Salmón').getByText('Se acabó', { exact: true }).first()).toBeVisible()

  await page.getByRole('button', { name: 'Guardar 2 cambios' }).click()
  await expect(page.getByText('Guardado.')).toBeVisible()
  await expect(row('Pechuga de pollo').getByText('450 g')).toBeVisible()
  await expect(page.getByText('Salmón')).toHaveCount(0)

  await page.goto('/stock')
  await expect(page.getByText('450 g')).toBeVisible()
  await expect(page.getByText('Salmón')).toHaveCount(0)
})
