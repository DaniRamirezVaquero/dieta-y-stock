import { expect, test, type Page } from '@playwright/test'
import { addMeasurementFromProfile, saveProfileGroup, startProfile } from './helpers.js'

const PASSWORD = 'secreto-123'

async function signUp(page: Page, email: string) {
  await page.goto('/crear-cuenta')
  await page.getByLabel('Email').fill(email)
  await page.getByLabel('Contraseña', { exact: true }).fill(PASSWORD)
  await page.getByRole('button', { name: 'Crear cuenta' }).click()
  await expect(page.getByRole('heading', { name: 'Tu casa' })).toBeVisible()
}

async function signIn(page: Page, email: string) {
  await page.goto('/entrar')
  await page.getByLabel('Email').fill(email)
  await page.getByLabel('Contraseña', { exact: true }).fill(PASSWORD)
  await page.getByRole('button', { name: 'Entrar', exact: true }).click()
  await expect(page.getByRole('link', { name: 'Hoy', exact: true })).toBeVisible()
}

async function fillProfile(page: Page, birthDate: string, height: string) {
  await page.getByLabel('Nacimiento').fill(birthDate)
  await page.getByLabel('Altura (cm)').fill(height)
  await page.getByRole('button', { name: 'Guardar perfil' }).click()
  await expect(page.getByRole('button', { name: /^Datos personales/ })).toBeVisible()
}

async function addMeasurement(page: Page, weight: string, bodyFat: string) {
  await addMeasurementFromProfile(page, weight, bodyFat)
}

// El resumen de «Más» es de quien mira; para abrir el perfil de la otra persona se cambia antes el selector.
async function openProfileFromMore(page: Page, name: string) {
  await selectPerson(page, name)
  await page.getByRole('link', { name: `Perfil de ${name}` }).click()
}

async function selectPerson(page: Page, name: string) {
  const summary = page.getByRole('link', { name: `Progreso de ${name}` })
  if (!(await summary.isVisible())) await page.getByRole('group', { name: 'Ver resumen de' }).getByText(name, { exact: true }).click()
}

test('cada persona edita lo suyo y el objetivo se calcula', async ({ page }, testInfo) => {
  const stamp = `${testInfo.project.name}-${Date.now()}`
  const adminEmail = `admin+${stamp}@test.local`
  const viewerEmail = `viewer+${stamp}@test.local`

  // Daniel crea la casa
  await signUp(page, adminEmail)
  await page.getByRole('button', { name: /Monto la casa/ }).click()
  await page.getByLabel('Nombre de la casa').fill('Casa de Daniel')
  await page.getByLabel('Tu nombre').fill('Daniel')
  await page.getByRole('button', { name: 'Crear mi casa' }).click()
  await page.getByRole('navigation', { name: 'Principal' }).getByRole('link', { name: 'Más' }).click()
  await page.getByText('Ajustes').click()
  const code = (await page.getByText(/^[A-Z0-9]{4}-[A-Z0-9]{4}$/).textContent()) ?? ''
  await page.getByRole('button', { name: 'Cerrar sesión' }).click()

  // La pareja se une
  await signUp(page, viewerEmail)
  await page.getByRole('button', { name: /Me invitan/ }).click()
  await page.getByLabel('Código de la casa').fill(code)
  await page.getByLabel('Tu nombre').fill('Pareja')
  await page.getByRole('button', { name: 'Unirme' }).click()
  await page.getByRole('navigation', { name: 'Principal' }).getByRole('link', { name: 'Más' }).click()
  await page.getByText('Ajustes').click()
  await page.getByRole('button', { name: 'Cerrar sesión' }).click()

  // Daniel: sin perfil → perfil → medida → objetivo
  await signIn(page, adminEmail)
  await page.getByRole('navigation', { name: 'Principal' }).getByRole('link', { name: 'Más' }).click()
  await expect(page.getByRole('link', { name: 'Progreso de Daniel' })).toContainText('Aún no hay peso')
  await openProfileFromMore(page, 'Daniel')
  await startProfile(page)
  await page.getByRole('button', { name: 'Hombre' }).click()
  await page.getByRole('button', { name: 'Perder grasa' }).click()
  await fillProfile(page, '1990-05-10', '178')
  await page.getByRole('button', { name: /^Objetivo/ }).click()
  await page.getByRole('button', { name: 'Manual' }).click()
  await saveProfileGroup(page)
  await expect(page.getByRole('link', { name: 'Apuntar peso' })).toBeVisible()
  await addMeasurement(page, '80', '20')
  await page.getByRole('button', { name: /Cómo sale/ }).click()
  await expect(page.getByText(/masa magra de 64 kg/)).toBeVisible()
  await expect(page.getByText('1.928').first()).toBeVisible()
  await page.getByRole('navigation', { name: 'Principal' }).getByRole('link', { name: 'Más' }).click()
  await page.getByText('Ajustes').click()
  await page.getByRole('button', { name: 'Cerrar sesión' }).click()

  // La pareja: lee el perfil de Daniel y edita el suyo
  await signIn(page, viewerEmail)
  await page.getByRole('navigation', { name: 'Principal' }).getByRole('link', { name: 'Más' }).click()
  await selectPerson(page, 'Daniel')
  await expect(page.getByRole('link', { name: 'Progreso de Daniel' })).toContainText('1.928')
  await openProfileFromMore(page, 'Daniel')
  await expect(page.getByText('Solo Daniel puede cambiar sus datos.')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Guardar perfil' })).toHaveCount(0)
  await expect(page.getByRole('button', { name: '+ Nueva medida' })).toHaveCount(0)

  await page.getByRole('main').getByRole('link', { name: 'Más' }).click()
  await openProfileFromMore(page, 'Pareja')
  await startProfile(page)
  await page.getByRole('button', { name: 'Mujer' }).click()
  await fillProfile(page, '1992-03-01', '165')
  await addMeasurement(page, '60', '25')
  await page.getByRole('button', { name: /Cómo sale/ }).click()
  await expect(page.getByText(/masa magra de 45 kg/)).toBeVisible()
})
