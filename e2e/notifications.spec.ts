import { readFileSync } from 'node:fs'
import { expect, test, type Locator, type Page } from '@playwright/test'
import { createHousehold, currentMonday, importDietStartingToday, signUp } from './helpers.js'

// Si se define, el test deja capturas de Avisos y del horario del perfil (claro y oscuro).
const SHOTS_DIR = process.env.SHOTS_DIR

async function takeShots(page: Page, name: string, scheme: string) {
  if (SHOTS_DIR) await page.screenshot({ path: `${SHOTS_DIR}/${name}-${scheme}.png`, fullPage: true })
}

// Lo que el navegador de test no tiene: un servicio push. Se simula PushManager con una suscripción que sobrevive a
// recargar (localStorage) y cuyas claves cumplen los CHECK de push_subscriptions.
async function fakePushManager(page: Page) {
  await page.addInitScript(() => {
    const keys = { p256dh: 'B'.padEnd(87, 'A'), auth: 'A'.repeat(22) }
    const subscription = {
      endpoint: 'https://push.example.test/e2e-abc',
      toJSON: () => ({ endpoint: subscription.endpoint, keys }),
      unsubscribe: async () => {
        localStorage.removeItem('fake-push')
        return true
      },
    }
    // Chromium headless da el permiso por «denied» aunque se conceda al contexto: se fija a «granted».
    const notification = (globalThis as unknown as { Notification: object }).Notification
    Object.defineProperty(notification, 'permission', { get: () => 'granted', configurable: true })
    Object.defineProperty(notification, 'requestPermission', { value: async () => 'granted', configurable: true })
    // Este tsconfig no incluye los tipos del DOM: se tipa a mano lo mínimo.
    const manager = (globalThis as unknown as { PushManager: { prototype: Record<string, unknown> } }).PushManager
    manager.prototype.getSubscription = async () => (localStorage.getItem('fake-push') ? subscription : null)
    manager.prototype.subscribe = async () => {
      localStorage.setItem('fake-push', '1')
      return subscription
    }
  })
}

// Guardado automático: se escribe y se sale del campo (como haría una persona, tocando fuera). `fill` no enfoca los
// campos de hora y `blur()` no los suelta, así que se enfoca al escribir y se toca fuera.
async function fillAndLeave(page: Page, field: Locator, value: string) {
  await field.focus()
  await field.fill(value)
  await page.getByRole('heading', { level: 1 }).click()
}

// Como en el build de Vite, las variables del entorno mandan sobre .env.local (así se prueba contra una pila aparte).
const env = {
  ...Object.fromEntries(
    readFileSync('.env.local', 'utf-8')
      .split(/\r?\n/)
      .filter((line) => line.includes('='))
      .map((line) => [line.slice(0, line.indexOf('=')), line.slice(line.indexOf('=') + 1)]),
  ),
  ...Object.fromEntries(
    Object.entries(process.env).filter((entry): entry is [string, string] => entry[0].startsWith('VITE_') && entry[1] !== undefined),
  ),
}

const isWeekend = (): boolean => [0, 6].includes(new Date().getDay())

test('avisos: activar en el móvil, preferencias, horario del perfil y necesidades de las comidas', async ({ page, context }, testInfo) => {
  const stamp = `${testInfo.project.name}-${Date.now()}`
  const scheme = testInfo.project.name.includes('dark') ? 'dark' : 'light'
  await context.grantPermissions(['notifications'])
  await fakePushManager(page)
  await signUp(page, `avisos+${stamp}@test.local`)
  await createHousehold(page, 'Casa de Daniel', 'Daniel')

  // Más › Avisos
  await page.getByRole('navigation').getByRole('link', { name: 'Más', exact: true }).click()
  await page.getByText('Ajustes').click()
  await page.getByRole('link', { name: 'Avisos' }).click()
  await expect(page.getByRole('heading', { name: 'Avisos', level: 1 })).toBeVisible()
  const enable = page.getByRole('button', { name: 'Activar avisos' })
  const unsupported = page.getByText('Este navegador no recibe avisos.')
  await expect(enable.or(unsupported)).toBeVisible()
  if (await unsupported.isVisible()) {
    throw new Error('Los avisos no están disponibles: falta VITE_VAPID_PUBLIC_KEY en .env.local (node scripts/generate-vapid-keys.mjs) y parar el vite preview del puerto 4173.')
  }

  // Activar y comprobar que se mantiene tras recargar
  await enable.click()
  await expect(page.getByText('Este móvil recibe tus avisos.')).toBeVisible()
  await page.reload()
  await expect(page.getByText('Este móvil recibe tus avisos.')).toBeVisible()

  // Preferencias con guardado automático: la hora al salir del campo y la casilla al cambiar; sin botón «Guardar»
  await expect(page.getByRole('button', { name: /^Guardar/ })).toHaveCount(0)
  await fillAndLeave(page, page.getByLabel('Hora', { exact: true }), '20:30')
  await expect(page.getByRole('status').filter({ hasText: 'Guardado.' })).toBeVisible()
  await page.getByRole('checkbox', { name: 'Avisarme la víspera' }).uncheck()
  await expect(page.getByRole('status').filter({ hasText: 'Guardado.' })).toBeVisible()
  // Con la víspera desactivada la hora sigue visible, deshabilitada
  await expect(page.getByLabel('Hora', { exact: true })).toBeDisabled()
  await fillAndLeave(page, page.getByLabel('Minutos antes'), '500')
  await expect(page.getByLabel('Minutos antes')).toHaveAccessibleDescription(/entre 0 y 180/)
  await fillAndLeave(page, page.getByLabel('Minutos antes'), '45')
  await expect(page.getByRole('status').filter({ hasText: 'Guardado.' })).toBeVisible()
  await fillAndLeave(page, page.getByLabel('Hora del aviso'), '18:15')
  await expect(page.getByRole('status').filter({ hasText: 'Guardado.' })).toBeVisible()
  await fillAndLeave(page, page.getByLabel('Hora del recordatorio'), '08:30')
  await expect(page.getByRole('status').filter({ hasText: 'Guardado.' })).toBeVisible()
  await page.getByRole('checkbox', { name: 'Avisarme del batido' }).uncheck()
  await expect(page.getByRole('status').filter({ hasText: 'Guardado.' })).toBeVisible()
  await takeShots(page, 'avisos', scheme)
  await page.reload()
  await expect(page.getByRole('checkbox', { name: 'Avisarme del batido' })).not.toBeChecked()
  await expect(page.getByRole('checkbox', { name: 'Avisarme para revisarla' })).toBeChecked()
  const thaw = page.getByRole('checkbox', { name: 'Avisarme la víspera' })
  await expect(thaw).not.toBeChecked()
  await thaw.check()
  await expect(page.getByLabel('Hora', { exact: true })).toHaveValue('20:30')
  await expect(page.getByLabel('Minutos antes')).toHaveValue('45')
  await expect(page.getByRole('checkbox', { name: 'Avisarme si falta algo' })).toBeChecked()
  await expect(page.getByLabel('Hora del aviso')).toHaveValue('18:15')
  await expect(page.getByLabel('Hora del recordatorio')).toHaveValue('08:30')

  // Perfil › Horario: almuerzo laborable a las 14:00 y de fin de semana a las 15:00
  await page.getByRole('navigation').getByRole('link', { name: 'Más', exact: true }).click()
  await page.locator('a[href^="/mas/perfil/"]').first().click()
  await expect(page.getByRole('heading', { name: 'Horario' })).toBeVisible()
  const lunch = page.getByLabel('Almuerzo', { exact: true })
  await expect(page.getByRole('button', { name: 'Guardar horario' })).toHaveCount(0)
  await fillAndLeave(page, lunch, '14:00')
  await expect(page.getByRole('status').filter({ hasText: 'Guardado.' })).toBeVisible()
  await page.getByRole('button', { name: 'Fin de semana' }).click()
  await fillAndLeave(page, lunch, '15:00')
  await expect(page.getByRole('status').filter({ hasText: 'Guardado.' })).toBeVisible()
  await takeShots(page, 'perfil-horario', scheme)

  // Con la dieta de ejemplo, «Hoy» enseña la hora del almuerzo de este tipo de día
  await page.getByRole('navigation').getByRole('link', { name: 'Más', exact: true }).click()
  await page.getByRole('link', { name: 'Alimentos' }).click()
  await page.getByRole('button', { name: 'Cargar alimentos y platos' }).click()
  await expect(page.getByText('Pechuga de pollo')).toBeVisible()
  await importDietStartingToday(page, currentMonday())
  await page.getByRole('link', { name: 'Hoy', exact: true }).click()
  await expect(page.getByText(isWeekend() ? 'Almuerzo · 15:00' : 'Almuerzo · 14:00')).toBeVisible()

  // La app sube las necesidades de hoy … hoy + 7 (REST con el token de la sesión)
  const token = await page.evaluate(() => {
    const key = Object.keys(localStorage).find((name) => name.startsWith('sb-') && name.endsWith('-auth-token'))
    return key ? (JSON.parse(localStorage.getItem(key) ?? '{}') as { access_token?: string }).access_token : undefined
  })
  expect(token).toBeTruthy()
  await expect
    .poll(
      async () => {
        const response = await page.request.get(`${env.VITE_SUPABASE_URL}/rest/v1/meal_needs?select=need_date,meal`, {
          headers: { apikey: env.VITE_SUPABASE_ANON_KEY, Authorization: `Bearer ${token}` },
        })
        const rows = (await response.json()) as { need_date: string; meal: string }[]
        return Array.isArray(rows) ? rows.length : 0
      },
      { timeout: 20_000, message: 'meal_needs sigue vacío: la app no ha subido las necesidades de las comidas' },
    )
    .toBeGreaterThan(8)
})
