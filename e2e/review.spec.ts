import { expect, test } from '@playwright/test'
import { createHousehold, signUp, TEST_PNG, createManualProfile, startProfile } from './helpers.js'

// Fase 43 C: el asistente de revisión (báscula → perímetros → fotos) y las fotos privadas de «Progreso».
test('la revisión guarda medidas y una foto de prueba, y la foto se ve, se compara y se borra', async ({ page }, testInfo) => {
  await signUp(page, `review+${testInfo.project.name}-${Date.now()}@test.local`)
  await createHousehold(page, 'Casa de revisión', 'Revisora')

  // El perfil hace falta para programar la fecha de la próxima revisión.
  await page.getByRole('link', { name: 'Más', exact: true }).click()
  await page.getByRole('link', { name: 'Perfil de Revisora' }).click()
  await startProfile(page)
  await page.getByRole('button', { name: 'Mujer' }).click()
  await page.getByRole('button', { name: 'Perder grasa' }).click()
  await page.getByLabel('Nacimiento').fill('1990-05-10')
  await page.getByLabel('Altura (cm)').fill('165')
  await createManualProfile(page)
  await page.getByRole('link', { name: 'Progreso', exact: true }).click()

  await page.getByRole('region', { name: 'Revisión' }).getByRole('link', { name: /^Medidas/ }).click()
  await expect(page.getByRole('heading', { name: 'Revisión · Báscula' })).toBeVisible()
  await page.getByLabel('Peso (kg)').fill('62,4')
  await page.getByLabel('% graso').fill('27,1')
  await page.getByRole('button', { name: 'Siguiente' }).click()
  await page.getByLabel('Pecho (cm)').fill('90')
  await page.getByLabel('Bíceps D (cm)').fill('28,2')
  await page.getByLabel('Bíceps I (cm)').fill('27,6')
  await page.getByRole('button', { name: 'Siguiente' }).click()

  await expect(page.getByRole('heading', { name: 'Revisión · Fotos' })).toBeVisible()
  await page.getByLabel('Foto de frente').setInputFiles({ name: 'frente.png', mimeType: 'image/png', buffer: TEST_PNG })
  await expect(page.getByRole('button', { name: 'Hacer foto de perfil' })).toBeVisible()
  await page.getByRole('button', { name: 'Saltar esta foto' }).click()
  await page.getByRole('button', { name: 'Saltar y terminar' }).click()
  await expect(page.getByText('1 de 3 fotos, vinculadas a las medidas de hoy')).toBeVisible()
  await page.getByRole('button', { name: 'Ahora no' }).click()

  // De vuelta en «Progreso»: la tarjeta pide la segunda parte, los perímetros nuevos y la foto.
  await expect(page.getByRole('heading', { name: 'Progreso' })).toBeVisible()
  const review = page.getByRole('region', { name: 'Revisión' })
  await expect(review.getByText('Falta una parte')).toBeVisible()
  await expect(review.getByRole('link', { name: 'Ver cómo ha ido' })).toBeVisible()
  const biceps = page.getByRole('link', { name: /Bíceps/ })
  await expect(biceps).toContainText('D 28,2')
  await expect(biceps).toContainText('I 27,6')
  await expect(page.getByRole('link', { name: /Pecho/ })).toContainText('90')
  const photosFold = page.getByRole('button', { name: /^Fotos/ })
  await expect(photosFold).toHaveAccessibleDescription('1 foto en 1 revisión')
  await photosFold.click()
  // El enlace está dentro de la sección que se acaba de desplegar: en CI el toque a veces no navegaba.
  await expect(async () => {
    await page.getByRole('link', { name: 'Ver y comparar' }).click({ timeout: 2_000 })
    await expect(page).toHaveURL(/\/progreso\/fotos/, { timeout: 2_000 })
  }).toPass({ timeout: 15_000 })

  // La foto vuelve del bucket privado (dirección firmada) y lleva las medidas de ese día.
  await expect(page.getByRole('heading', { name: 'Fotos', level: 1 })).toBeVisible()
  const image = page.getByRole('img', { name: /Frente/ })
  // La <img> no existe hasta que llega la dirección firmada del bucket: en CI esa
  // petición a veces tarda más que los 5 s por defecto y el test fallaba sin ser
  // un fallo de la app. Se espera como en catalog.spec.ts con Gemini.
  await expect(image).toBeVisible({ timeout: 15_000 })
  await expect
    .poll(() => image.evaluate((element) => (element as unknown as { naturalWidth: number }).naturalWidth), { timeout: 15_000 })
    .toBeGreaterThan(0)
  await expect(page.getByText('62,4 kg · 27,1 %')).toBeVisible()

  await page.getByRole('button', { name: /Abrir/ }).click()
  const dialog = page.getByRole('dialog')
  await expect(dialog.getByText(/Medidas del/)).toBeVisible()
  await dialog.getByRole('button', { name: 'Borrar foto' }).click()
  await dialog.getByRole('button', { name: 'Pulsa otra vez para borrar la foto' }).click()
  await expect(page.getByText(/Aún no hay fotos de frente/)).toBeVisible()
})
