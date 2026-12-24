import { expect, test, type Page } from '@playwright/test'
import { createHousehold, signUp } from './helpers.js'

// Requiere supabase/functions/.env con GEMINI_FAKE=1 y Supabase local con la función servida.
const PDF = 'e2e/fixtures/dieta-corta.pdf'
const SLOW = { timeout: 60_000 }

async function prepareHousehold(page: Page, stamp: string) {
  await signUp(page, `subida+${stamp}@test.local`)
  await createHousehold(page, 'Casa de Daniel', 'Daniel')
  await page.getByRole('link', { name: 'Más' }).click()
  await page.getByRole('link', { name: 'Alimentos' }).click()
  await page.getByRole('button', { name: 'Cargar alimentos y platos' }).click()
  await expect(page.getByText('Pechuga de pollo')).toBeVisible()
  await page.goto('/mas/dietas')
  await page.getByRole('link', { name: 'Importar dieta' }).first().click()
}

test('sube el PDF, sigue el progreso, llega a la revisión y guarda la dieta', async ({ page }, testInfo) => {
  test.setTimeout(120_000)
  await prepareHousehold(page, `pantalla-${testInfo.project.name}-${Date.now()}`)

  await page.locator('input[type=file]').setInputFiles(PDF)
  await expect(page.getByRole('progressbar').first()).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Revisa la dieta' })).toBeVisible(SLOW)
  // El plato de la semana que el índice no listaba llega con receta (petición final de complementos): son 2 y ninguno vacío.
  await expect(page.getByText('Platos nuevos (2)')).toBeVisible()
  await expect(page.getByText('Faltan los ingredientes')).toHaveCount(0)
  // El desayuno trae «pan integral o de centeno»: se junta en el genérico y no hay nada que elegir entre panes.
  // La revisión lo cuenta: «Pan integral» recoge el de centeno.
  await page.getByRole('button', { name: /Así queda/ }).click()
  await expect(page.getByRole('heading', { name: 'Juntado en un genérico (1)' })).toBeVisible()
  await expect(page.getByRole('listitem').filter({ hasText: 'Pan de centeno' })).toContainText('Pan integral')
  await page.getByRole('button', { name: 'Guardar y elegir las opciones' }).click()
  await expect(page.getByRole('heading', { name: 'Elige tus opciones' })).toBeVisible()
  await expect(page.getByRole('radio', { name: /Pan de centeno/ })).toHaveCount(0)
  await page.goto(page.url().replace(/\/opciones$/, ''))
  await expect(page.getByText(/Pan integral/).first()).toBeVisible()
  await expect(page.getByText(/Pan de centeno/)).toHaveCount(0)
})

test('la importación sigue en segundo plano al ir a otra pantalla y se revisa desde la franja', async ({ page }, testInfo) => {
  test.setTimeout(120_000)
  await prepareHousehold(page, `fondo-${testInfo.project.name}-${Date.now()}`)

  await page.locator('input[type=file]').setInputFiles(PDF)
  await expect(page.getByRole('progressbar').first()).toBeVisible()

  // Navegación de la app, no page.goto: una recarga abandonaría la importación.
  await page.getByRole('link', { name: 'Hoy', exact: true }).click()
  await expect(page.getByText(/Importando la dieta|Dieta leída/)).toBeVisible()
  await expect(page.getByText(/Dieta leída/)).toBeVisible(SLOW)

  await page.getByRole('link', { name: 'Revisar' }).click()
  await expect(page.getByRole('heading', { name: 'Revisa la dieta' })).toBeVisible()
})
