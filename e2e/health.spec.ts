import { expect, test, type Page } from '@playwright/test'
import { createHousehold, signUp } from './helpers.js'

// Si se define, el test deja capturas de Salud, de la casilla del perfil y del objetivo (claro y oscuro).
const SHOTS_DIR = process.env.SHOTS_DIR

async function takeShots(page: Page, name: string, scheme: string) {
  if (SHOTS_DIR) await page.screenshot({ path: `${SHOTS_DIR}/${name}-${scheme}.png`, fullPage: true })
}

test('Más › Salud explica que Health Connect es de la app de Android', async ({ page }, testInfo) => {
  await signUp(page, `salud+${testInfo.project.name}-${Date.now()}@test.local`)
  await createHousehold(page, 'Casa de Salud', 'Daniel')

  await page.getByRole('link', { name: 'Más', exact: true }).click()
  await page.getByText('Ajustes').click()
  await page.getByRole('link', { name: 'Salud' }).click()

  await expect(page.getByRole('heading', { name: 'Salud' })).toBeVisible()
  await expect(page.getByText(/Esto funciona en la app de Android/)).toBeVisible()
  await expect(page.getByRole('link', { name: 'Política de privacidad' })).toHaveAttribute('href', '/privacypolicy.html')
  await expect(page.getByRole('button', { name: /Conectar/ })).toHaveCount(0)
  await expect(page.getByText('Sin conectar')).toBeVisible()
  await takeShots(page, 'salud', testInfo.project.name)
})

test('la política de privacidad se sirve como página estática', async ({ page }) => {
  await page.goto('/privacypolicy.html')
  await expect(page.getByRole('heading', { name: 'Política de privacidad' })).toBeVisible()
})

// Usa a Dani del seed (npm run db:reset): 7 días de actividad. Las dos ejecuciones (claro y oscuro) pueden coincidir,
// así que la casilla se deja marcada en lugar de desmarcarla al final.
test('con «Usar mi actividad real» el objetivo usa la media de actividad', async ({ page }, testInfo) => {
  await page.goto('/entrar')
  await page.getByLabel('Email').fill('dani@demo.test')
  await page.getByLabel('Contraseña', { exact: true }).fill('demo-1234')
  await page.getByRole('button', { name: 'Entrar', exact: true }).click()
  await expect(page.getByRole('link', { name: 'Hoy', exact: true })).toBeVisible()

  await page.getByRole('link', { name: 'Más', exact: true }).click()
  await page.getByRole('link', { name: /Perfil de (Daniel|Dani)/ }).click()

  const box = page.getByRole('checkbox', { name: 'Usar mi actividad real (Health Connect)' })
  await expect(box).toBeVisible()
  await box.setChecked(true)
  await takeShots(page, 'perfil-casilla', testInfo.project.name)
  await page.getByRole('button', { name: 'Guardar perfil' }).click()
  await expect(page.getByText('Perfil guardado.')).toBeVisible()

  await page.reload()
  // «Cómo sale» llega plegado cuando hay oferta del Recomendado: la fuente de la actividad está dentro.
  const how = page.getByRole('button', { name: /Cómo sale/ })
  if ((await how.getAttribute('aria-expanded')) === 'false') await how.click()
  await expect(page.getByText(/Actividad: mediana de \d+ días?/)).toBeVisible()
  await takeShots(page, 'objetivo-actividad', testInfo.project.name)
})

// Ana del seed no tiene actividad: con la casilla marcada el objetivo dice cuántos días hay y usa el nivel.
test('con la casilla y sin datos suficientes el objetivo lo explica y enlaza a Salud', async ({ page }, testInfo) => {
  await page.goto('/entrar')
  await page.getByLabel('Email').fill('ana@demo.test')
  await page.getByLabel('Contraseña', { exact: true }).fill('demo-1234')
  await page.getByRole('button', { name: 'Entrar', exact: true }).click()
  await expect(page.getByRole('link', { name: 'Hoy', exact: true })).toBeVisible()

  await page.getByRole('link', { name: 'Más', exact: true }).click()
  await page.getByRole('link', { name: /Perfil de Ana/ }).click()
  await page.getByRole('checkbox', { name: 'Usar mi actividad real (Health Connect)' }).setChecked(true)
  await page.getByRole('button', { name: 'Guardar perfil' }).click()
  await expect(page.getByText('Perfil guardado.')).toBeVisible()

  await page.reload()
  await expect(page.getByText(/Solo 0 de los últimos 14 días tienen actividad válida \(hacen falta 5\)/)).toBeVisible()
  await expect(page.getByRole('link', { name: 'Ver Salud' })).toHaveAttribute('href', '/mas/salud')
  await takeShots(page, 'objetivo-insuficiente', testInfo.project.name)
})
