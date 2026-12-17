import { expect, test, type Page } from '@playwright/test'
import { createHousehold, currentMonday, importDietStartingToday, signUp, pickOption } from './helpers.js'

// Si se define, el test deja capturas del ticket, de la ficha y de la lista (claro y oscuro, a 390 px).
const SHOTS_DIR = process.env.SHOTS_DIR
const TICKET = 'e2e/fixtures/ticket-mercadona.pdf'

async function takeShots(page: Page, name: string, scheme: string) {
  if (!SHOTS_DIR) return
  await page.setViewportSize({ width: 390, height: 844 })
  await page.screenshot({ path: `${SHOTS_DIR}/${name}-${scheme}.png`, fullPage: true })
}

const row = (page: Page, description: string) => page.locator('li').filter({ hasText: description })

async function openFood(page: Page, search: string, name: RegExp) {
  await page.goto('/mas/alimentos')
  await page.getByLabel('Buscar', { exact: true }).fill(search)
  await page.getByRole('link', { name }).first().click()
  await expect(page.getByRole('heading', { name: 'Editar alimento' })).toBeVisible()
  await expect(page.getByLabel('Kcal')).not.toHaveValue('')
}

async function saveFood(page: Page) {
  await page.getByRole('button', { name: 'Guardar' }).click()
  await expect(page.getByRole('heading', { name: 'Alimentos' })).toBeVisible()
}

async function addMeasurementAndProfile(page: Page) {
  await page.goto('/mas')
  await page.getByRole('link', { name: /Daniel/ }).click()
  await page.getByRole('button', { name: 'Hombre' }).click()
  await page.getByRole('button', { name: 'Perder grasa' }).click()
  await page.getByLabel('Nacimiento').fill('1990-05-10')
  await page.getByLabel('Altura (cm)').fill('178')
  await page.getByRole('button', { name: 'Guardar perfil' }).click()
  await expect(page.getByText('Perfil guardado.')).toBeVisible()
  await page.getByRole('button', { name: '+ Nueva medida' }).click()
  await page.getByLabel('Peso (kg)').fill('83')
  await page.getByLabel('Grasa (%)').fill('22')
  await page.getByRole('button', { name: 'Guardar medida' }).click()
  await expect(page.getByRole('button', { name: '+ Nueva medida' })).toBeVisible()
}

test('Mercadona: vincular en la ficha, macros, lista con el producto y ticket con propuestas', async ({ page }, testInfo) => {
  const stamp = `${testInfo.project.name}-${Date.now()}`
  const scheme = testInfo.project.name.includes('dark') ? 'dark' : 'light'
  // Open Food Facts no se llama de verdad: respuesta fija (con CORS, porque la app llama desde otro origen).
  await page.route('**/world.openfoodfacts.org/**', (route) =>
    route.fulfill({
      status: 200,
      headers: { 'access-control-allow-origin': '*' },
      json: { status: 1, product: { nutriments: { 'energy-kcal_100g': 63, proteins_100g: 4.3, carbohydrates_100g: 5.2, fat_100g: 3 } } },
    }),
  )
  await signUp(page, `mercadona+${stamp}@test.local`)
  await createHousehold(page, 'Casa de Daniel', 'Daniel')
  await page.getByRole('link', { name: 'Más' }).click()
  await page.getByRole('link', { name: 'Alimentos' }).click()
  await page.getByRole('button', { name: 'Cargar alimentos y platos' }).click()
  await expect(page.getByText('Pechuga de pollo')).toBeVisible()
  await importDietStartingToday(page, currentMonday())

  // 1. Ficha de la pechuga: buscar, vincular y usar su formato como formato de compra
  await openFood(page, 'pechuga', /Pechuga de pollo/)
  await page.getByRole('button', { name: 'Vincular a Mercadona' }).click()
  await page.getByRole('button', { name: /Filetes pechuga de pollo/ }).click()
  await expect(page.getByText('Bandeja · ≈520 g')).toBeVisible()
  await page.getByRole('button', { name: 'Usar como formato de compra' }).click()
  await expect(page.getByLabel('Unidad de compra')).toHaveValue('Bandeja')
  await takeShots(page, 'mercadona-ficha', scheme)
  await saveFood(page)
  // Recargar mantiene el vínculo
  await openFood(page, 'pechuga', /Pechuga de pollo/)
  await expect(page.getByText('Filetes pechuga de pollo')).toBeVisible()
  await expect(page.getByLabel('Unidad de compra')).toHaveValue('Bandeja')

  // 2. Ficha del yogur: el pack de 6 y los macros de Open Food Facts (EAN de la función en modo falso)
  await openFood(page, 'yogur natural', /^Yogur natural(?! 0)/)
  await page.getByRole('button', { name: 'Vincular a Mercadona' }).click()
  await page.getByRole('button', { name: /Yogur natural/ }).first().click()
  await expect(page.getByText('Pack 6 × 125 g · 750 g')).toBeVisible()
  await page.getByRole('button', { name: 'Usar como formato de compra' }).click()
  await expect(page.getByLabel('Unidad de compra')).toHaveValue('Pack')
  await page.getByLabel('Kcal').fill('1')
  await page.getByRole('button', { name: 'Traer macros del producto' }).click()
  // Ya había macros escritos (D6): se pide confirmar antes de pisarlos
  await page.getByRole('button', { name: 'Sustituir' }).click()
  await expect(page.getByText(/Macros por 100 g de Open Food Facts: 63 kcal/)).toBeVisible()
  await expect(page.getByLabel('Kcal')).toHaveValue('63')
  await expect(page.getByLabel('Proteína (g)')).toHaveValue('4,3')
  await saveFood(page)
  await openFood(page, 'yogur natural', /^Yogur natural(?! 0)/)
  await expect(page.getByText('Pack 6 × 125 g · 750 g')).toBeVisible()
  await expect(page.getByLabel('Kcal')).toHaveValue('63')

  // 3. Lista de la compra: la pechuga enseña el envase de su producto en «Detalles»
  await addMeasurementAndProfile(page)
  await page.goto(`/compra?semana=${currentMonday()}`)
  const pollo = page.locator('li').filter({ has: page.getByRole('checkbox', { name: /Pechuga de pollo/ }) })
  // La acción está tapada por la fila hasta deslizar; al llegar con el foco, la fila se abre sola.
  const details = pollo.getByRole('button', { name: 'Detalles de Pechuga de pollo', exact: true })
  await details.focus()
  await details.click()
  await expect(pollo.getByRole('group', { name: 'Detalles de Pechuga de pollo' }).getByText('Bandeja ≈520 g')).toBeVisible()
  // Sin foto no se dibuja ni hueco ni icono (D9)
  await expect(pollo.getByTestId('product-thumb-fallback')).toHaveCount(0)
  await takeShots(page, 'mercadona-lista', scheme)

  // 4. Ticket: la línea de la pechuga propone productos; elegir uno pone los gramos por unidad
  await page.goto('/stock/ticket')
  await page.getByLabel('PDF del ticket').setInputFiles(TICKET)
  await expect(page.getByRole('heading', { name: 'Revisa el ticket' })).toBeVisible()
  const pechuga = row(page, 'PECHUGA 2 UND')
  await pechuga.getByRole('button', { name: 'Cambiar' }).click()
  await expect(pechuga.getByRole('group', { name: 'Producto de Mercadona (opcional)' })).toBeVisible()
  // Con propuestas, el buscador queda tras un botón (D1)
  await expect(pechuga.getByLabel('Buscar en Mercadona')).toHaveCount(0)
  await expect(pechuga.getByRole('button', { name: 'Buscar otro producto' })).toBeVisible()
  await pechuga.getByLabel('g por unidad').fill('450')
  await pechuga.getByRole('button', { name: /Filetes pechuga de pollo/ }).click()
  await expect(pechuga.getByLabel('g por unidad')).toHaveValue('520')
  await expect(pechuga.getByText(/^= 520 g/)).toBeVisible()
  // Un alimento sin vínculo se vincula al importar con el producto elegido
  const atun = row(page, 'ATUN CLARO NATURAL')
  const change = atun.getByRole('button', { name: 'Cambiar' })
  if (await change.count()) await change.click()
  await pickOption(atun, 'Alimento', 'Atún al natural')
  await atun.getByRole('button', { name: /Atún claro natural/ }).first().click()
  await expect(atun.getByLabel('g por unidad')).toHaveValue('180')
  await takeShots(page, 'mercadona-ticket', scheme)
  // Las demás líneas sugeridas por palabras piden sus gramos, como en el ticket sin productos
  for (const [description, grams] of [['GAMBA PELADA CRUDA', '200'], ['CANONIGOS', '100']]) {
    const line = row(page, description)
    const open = line.getByRole('button', { name: 'Cambiar' })
    if (await open.count()) await open.click()
    await line.getByLabel('g por unidad').fill(grams)
  }
  await page.getByRole('button', { name: /^Añadir \d+ al stock/ }).click()
  await expect(page.getByText('Ticket añadido')).toBeVisible()
  await page.getByRole('link', { name: 'Ver stock' }).click()
  await expect(page.getByRole('link', { name: /Pechuga de pollo.*1 bandeja/ })).toBeVisible()

  // 5. El atún quedó vinculado por la importación
  await openFood(page, 'atun', /Atún al natural/)
  await expect(page.getByText('Atún claro natural')).toBeVisible()
})
