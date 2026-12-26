import { expect, test, type Page } from '@playwright/test'
import { createHousehold, currentMonday, importDietStartingToday, openManualFood, signUp, pickOption } from './helpers.js'

// Si se define, el test deja capturas de subida, revisión y resumen (claro y oscuro, a 390 px).
const SHOTS_DIR = process.env.SHOTS_DIR
const TICKET = 'e2e/fixtures/ticket-mercadona.pdf'
const TICKET_2 = 'e2e/fixtures/ticket-mercadona-2.pdf'

async function takeShots(page: Page, name: string, scheme: string) {
  if (!SHOTS_DIR) return
  await page.setViewportSize({ width: 390, height: 844 })
  await page.screenshot({ path: `${SHOTS_DIR}/${name}-${scheme}.png`, fullPage: true })
}

const row = (page: Page, description: string) => page.locator('li').filter({ hasText: description })

// Una línea sugerida con gramos sale compacta: «Cambiar» la abre.
async function open(page: Page, description: string) {
  const change = row(page, description).getByRole('button', { name: 'Cambiar' })
  if (await change.count()) await change.click()
}

async function chooseFood(page: Page, description: string, food: string, grams: string) {
  await open(page, description)
  const line = row(page, description)
  await pickOption(line, 'Alimento', food)
  await line.getByLabel('g por unidad').fill(grams)
}

// Crea el alimento desde la propia línea (sub-vista) y vuelve a ella con el alimento elegido.
async function createFoodFromLine(page: Page, description: string, name: string, grams: string) {
  await open(page, description)
  const line = row(page, description)
  await pickOption(line, 'Alimento', 'Crear alimento nuevo…')
  await expect(page.getByRole('heading', { name: 'Nuevo alimento' })).toBeVisible()
  await openManualFood(page, name)
  await page.getByLabel('Kcal').fill('20')
  await page.getByLabel('Proteína en gramos').fill('2')
  await page.getByLabel('Hidratos en gramos').fill('2')
  await page.getByLabel('Grasa en gramos').fill('0,5')
  await page.getByRole('button', { name: 'Guardar y usar' }).click()
  await expect(page.getByRole('heading', { name: 'Revisa el ticket' })).toBeVisible()
  await expect(line.getByRole('button', { name: /^Alimento / })).not.toHaveAccessibleName('Alimento No meter en el stock')
  await line.getByLabel('g por unidad').fill(grams)
}

async function ignoreAlways(page: Page, description: string) {
  await open(page, description)
  await row(page, description).getByRole('button', { name: 'No volver a preguntar' }).click()
}

async function openReview(page: Page, file: string) {
  await page.goto('/stock/ticket')
  await page.getByLabel('PDF del ticket').setInputFiles(file)
  await expect(page.getByRole('heading', { name: 'Revisa el ticket' })).toBeVisible()
}

test('ticket de Mercadona: leer, decidir lo nuevo, importar, repetir y reconocer solo', async ({ page }, testInfo) => {
  const stamp = `${testInfo.project.name}-${Date.now()}`
  const scheme = testInfo.project.name.includes('dark') ? 'dark' : 'light'
  await signUp(page, `ticket+${stamp}@test.local`)
  await createHousehold(page, 'Casa de Daniel', 'Daniel')

  await page.getByRole('link', { name: 'Más' }).click()
  await page.getByRole('link', { name: 'Alimentos' }).click()
  await page.getByRole('button', { name: 'Cargar alimentos y platos' }).click()
  await expect(page.getByText('Pechuga de pollo')).toBeVisible()
  await importDietStartingToday(page, currentMonday())

  // 1. Desde Stock al lector; subir el primer ticket
  await page.getByRole('navigation').getByRole('link', { name: 'Stock', exact: true }).click()
  await page.getByRole('link', { name: 'Leer ticket de Mercadona' }).click()
  await expect(page.getByRole('heading', { name: 'Ticket de Mercadona', level: 1 })).toBeVisible()
  await takeShots(page, 'ticket-subida', scheme)
  await page.getByLabel('PDF del ticket').setInputFiles(TICKET)
  await expect(page.getByRole('heading', { name: 'Revisa el ticket' })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Por decidir (6)' })).toBeVisible()
  // Todo cuadra: el ticket sintético suma su total, sin aviso.
  await expect(page.getByText(/Puede que falte/)).toHaveCount(0)

  // 2. Decidir las líneas nuevas: la equivalencia queda aprendida
  await chooseFood(page, 'PECHUGA 2 UND', 'Pechuga de pollo', '450')
  await chooseFood(page, 'ATUN CLARO NATURAL', 'Atún al natural', '52')
  await chooseFood(page, 'GAMBA PELADA CRUDA', 'Gambas peladas', '200')
  // Esta línea no tiene alimento: se crea sin salir del ticket y las demás líneas siguen como estaban.
  await createFoodFromLine(page, 'CANONIGOS', 'Canónigos E2E', '100')
  await expect(page.getByRole('heading', { name: 'Por decidir (6)' })).toBeVisible()
  await ignoreAlways(page, 'HIGIENICO DOBLE ROLL')
  await ignoreAlways(page, 'POVIDONA YODADA')
  await expect(page.getByText('Ignoradas (2)')).toBeVisible()
  await takeShots(page, 'ticket-revision', scheme)
  await page.getByRole('button', { name: 'Añadir 4 al stock' }).click()

  // 3. Resumen y stock
  await expect(page.getByText('Ticket añadido')).toBeVisible()
  await expect(page.getByText('4 productos al stock · 2 ignorados')).toBeVisible()
  await takeShots(page, 'ticket-resumen', scheme)
  await page.getByRole('link', { name: 'Ver stock' }).click()
  await expect(page.getByText('450 g').first()).toBeVisible()
  await expect(page.getByRole('link', { name: /Pechuga de pollo/ })).toHaveCount(1)

  // 4. El mismo ticket otra vez: todo se reconoce, pero no se importa dos veces
  await openReview(page, TICKET)
  await expect(page.getByRole('heading', { name: 'Ya conocidas (4)' })).toBeVisible()
  await expect(page.getByText('Ignoradas (2)')).toBeVisible()
  await expect(page.getByRole('heading', { name: /^Por decidir/ })).toHaveCount(0)
  await page.getByRole('button', { name: 'Añadir 4 al stock' }).click()
  await expect(page.getByRole('alert')).toHaveText('Este ticket ya está en el stock.')
  // Repetir no arregla nada: queda «Ver la lista» como única salida y no el botón de envío.
  await expect(page.getByRole('button', { name: /^Añadir/ })).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Ver la lista' })).toBeVisible()

  // 5. Otro ticket con las mismas descripciones: sin tocar nada
  await openReview(page, TICKET_2)
  await expect(page.getByRole('heading', { name: 'Ya conocidas (4)' })).toBeVisible()
  await expect(page.getByRole('heading', { name: /^Por decidir/ })).toHaveCount(0)
  await page.getByRole('button', { name: 'Añadir 4 al stock' }).click()
  await expect(page.getByText('Ticket añadido')).toBeVisible()
  await expect(page.getByRole('link', { name: 'Ver la lista' })).toHaveAttribute('href', '/compra?semana=2026-10-26')
  await page.getByRole('link', { name: 'Ver stock' }).click()
  // Stock agrupa por alimento (fase 35): las dos compras son una fila, con dos envases en su ficha.
  await expect(page.getByRole('link', { name: /Pechuga de pollo/ })).toHaveCount(1)
  await page.getByRole('link', { name: /Pechuga de pollo/ }).click()
  await expect(page.getByRole('heading', { name: 'Envases' }).locator('xpath=following::ul[1]/li')).toHaveCount(2)
})
