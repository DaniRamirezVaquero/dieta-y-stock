import { expect, test } from '@playwright/test'
import { createHousehold, PASSWORD, signUp } from './helpers.js'

// Fase 59: el acceso de solo lectura del nutricionista, de la invitación a la retirada.
test('invitar al nutricionista, que entre con el enlace y quitarle el acceso', async ({ page, browser }) => {
  const stamp = Date.now()
  await signUp(page, `dani-lector-${stamp}@demo.test`)
  await createHousehold(page, 'Casa Demo', 'Usuario 1')
  await page.getByRole('link', { name: 'Más', exact: true }).click()
  await page.getByRole('link', { name: 'Perfil de Usuario 1' }).click()
  await page.getByRole('button', { name: 'Crear enlace de invitación' }).click()
  const shown = await page.getByText(/\/invitacion\//).textContent()
  const path = shown!.slice(shown!.indexOf('/invitacion/'))

  const context = await browser.newContext()
  const reader = await context.newPage()
  await reader.goto(path)
  await reader.getByLabel('Tu nombre').fill('El nutricionista')
  await reader.getByLabel('Email').fill(`nutricionista-${stamp}@demo.test`)
  await reader.getByLabel('Contraseña', { exact: true }).fill(PASSWORD)
  await reader.getByRole('button', { name: 'Crear cuenta y ver su evolución' }).click()
  await expect(reader).toHaveURL(/\/lector/)
  // El alta (`reader-signup`) y el informe (`reader`) pasan por las Edge Functions de verdad.
  // El menú sale ya mientras carga; el titular, solo con el informe.
  await expect(reader.getByRole('heading', { level: 1 })).toBeVisible()
  await expect(reader.getByRole('navigation', { name: 'Principal' }).getByRole('link', { name: 'Stock' })).toHaveCount(0)

  await page.reload()
  await expect(page.getByRole('heading', { name: 'El nutricionista' })).toBeVisible()
  await page.getByRole('button', { name: 'Quitar acceso' }).click()
  await expect(page.getByText('El nutricionista ya no ve tus datos.')).toBeVisible()

  await reader.reload()
  await expect(reader.getByRole('heading', { name: 'Ya no tienes acceso' })).toBeVisible()
  await context.close()
})
