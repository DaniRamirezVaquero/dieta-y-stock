import { expect, test } from '@playwright/test'
import { createHousehold, signUp } from './helpers.js'

test('sin sesión redirige a entrar', async ({ page }) => {
  await page.goto('/stock')

  await expect(page.getByRole('heading', { name: 'Entrar' })).toBeVisible()
})

test('admin crea la casa y la pareja se une como consulta', async ({ page }, testInfo) => {
  const stamp = `${testInfo.project.name}-${Date.now()}`

  // Daniel crea la casa
  await signUp(page, `admin+${stamp}@test.local`)
  await createHousehold(page, 'Casa de Daniel', 'Daniel')

  await page.getByRole('link', { name: 'Más', exact: true }).click()
  await page.getByText('Ajustes').click()
  await expect(page.getByText('Admin', { exact: true })).toBeVisible()
  const codeText = (await page.getByText(/^[A-Z0-9]{4}-[A-Z0-9]{4}$/).textContent()) ?? ''
  expect(codeText).not.toBe('')

  // Recargar mantiene la ruta y la sesión
  await page.reload()
  await expect(page.getByRole('heading', { name: 'Más' })).toBeVisible()

  await page.getByText('Ajustes').click()
  await page.getByRole('button', { name: 'Cerrar sesión' }).click()
  await expect(page.getByRole('heading', { name: 'Entrar' })).toBeVisible()

  // La pareja se une con el código
  await signUp(page, `viewer+${stamp}@test.local`)
  await page.getByRole('button', { name: /Me invitan/ }).click()
  await page.getByLabel('Código de la casa').fill(codeText)
  await page.getByLabel('Tu nombre').fill('Pareja')
  await page.getByRole('button', { name: 'Unirme' }).click()
  await expect(page.getByRole('link', { name: 'Hoy', exact: true })).toHaveAttribute('aria-current', 'page')

  await page.getByRole('link', { name: 'Más', exact: true }).click()
  await page.getByText('Ajustes').click()
  await expect(page.getByText('Miembro', { exact: true }).first()).toBeVisible()
  await expect(page.getByText('Código para invitar')).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Cambiar nombre' })).toHaveCount(0)
})

test('el foco de teclado es visible', async ({ page }) => {
  await page.goto('/entrar')
  // Sin formulario pintado el tabulador no tiene a dónde ir y no hay nada enfocado.
  await expect(page.getByRole('heading', { name: 'Entrar' })).toBeVisible()

  await page.keyboard.press('Tab')

  const focused = page.locator(':focus')
  await expect(focused).toHaveCSS('outline-style', 'solid')
  await expect(focused).toHaveCSS('outline-width', '2px')
})

test('el tema oscuro del sistema se aplica', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'mobile-390-dark', 'solo en el proyecto oscuro')
  await page.goto('/entrar')

  await expect(page.locator('body')).toHaveCSS('background-color', 'rgb(15, 20, 17)')
})
