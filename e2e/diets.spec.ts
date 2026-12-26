import { readFileSync } from 'node:fs'
import { expect, test, type Page } from '@playwright/test'
import { createHousehold, signUp, swapNewFood, pickOption } from './helpers.js'

const DIET_JSON = readFileSync('src/test/fixtures/dieta-ejemplo.json', 'utf-8')
const SECOND_START = '2027-03-01'

async function importFixture(page: Page) {
  await page.getByRole('link', { name: 'Importar dieta' }).first().click()
  await page.getByRole('button', { name: '¿Gemini no puede? Hazlo a mano' }).click()
  await page.getByLabel('JSON de la dieta').fill(DIET_JSON)
  await page.getByRole('button', { name: 'Revisar dieta' }).click()
  await expect(page.getByRole('heading', { name: 'Revisa la dieta' })).toBeVisible()
}

async function expectNoDrink(page: Page) {
  await expect(page.getByRole('heading', { name: 'Elige tus opciones' })).toBeVisible()
  await expect(page.getByLabel('Leche', { exact: true })).toContainText('Sin leche')
  await expect(page.getByLabel('Café', { exact: true })).toContainText('Sin café')
  await expect(page.getByText(/Es una propuesta/)).toHaveCount(0)
}

async function resolveMisspelledFood(page: Page) {
  // «Pollo troceado» no existe: la importación lo crea sin datos y aquí se cambia por uno que ya tienes.
  await expect(page.getByRole('button', { name: 'Guardar y elegir las opciones' })).toBeVisible()
  await swapNewFood(page, 'Pollo troceado', 'Pechuga de pollo')
  await expect(page.getByRole('button', { name: 'Guardar y elegir las opciones', exact: true })).toBeVisible()
}

test('importa una dieta, resuelve un nombre, la ve vigente y reimporta reutilizando los platos', async ({ page }, testInfo) => {
  const stamp = `${testInfo.project.name}-${Date.now()}`
  await signUp(page, `dietas+${stamp}@test.local`)
  await createHousehold(page, 'Casa de Daniel', 'Daniel')

  // Catálogo inicial
  await page.getByRole('link', { name: 'Más', exact: true }).click()
  await page.getByRole('link', { name: 'Alimentos' }).click()
  await page.getByRole('button', { name: 'Cargar alimentos y platos' }).click()
  await expect(page.getByText('Pechuga de pollo')).toBeVisible()

  // Sin dietas
  await page.goto('/mas/dietas')
  await expect(page.getByText('Aún no tienes dietas')).toBeVisible()

  // Primera importación: plato y alimento nuevos + un nombre mal escrito
  await importFixture(page)
  await expect(page.getByText('Platos nuevos (2)')).toBeVisible()
  await expect(page.getByText('Alimentos nuevos (2)')).toBeVisible()
  await resolveMisspelledFood(page)
  await page.getByRole('button', { name: 'Guardar y elegir las opciones' }).click()

  // Al guardar se llega a «Elige tus opciones»: lo que se desmarca deja de salir en el horario
  await expect(page.getByRole('heading', { name: 'Elige tus opciones' })).toBeVisible()
  await page.getByRole('checkbox', { name: 'Yogur con plátano' }).uncheck()
  await page.getByRole('link', { name: 'Dieta de ejemplo' }).click()
  await expect(page.getByText('¿Salir sin guardar los cambios?')).toBeVisible()
  await page.getByRole('button', { name: 'Seguir aquí' }).click()
  await page.getByRole('button', { name: 'Guardar opciones' }).click()
  await expect(page.getByText('Opciones guardadas.')).toBeVisible()
  await page.getByRole('link', { name: 'Volver a la dieta' }).click()
  await expect(page.getByRole('heading', { name: 'Dieta de ejemplo' })).toBeVisible()
  await expect(page.getByText('Semana 2').first()).toBeVisible()
  await expect(page.getByText('Comida libre').first()).toBeVisible()
  await expect(page.getByText('1 descartada').first()).toBeVisible()
  await expect(page.getByText('Yogur con plátano')).toHaveCount(0)
  await expect(page.getByRole('link', { name: 'Elegir opciones' })).toBeVisible()

  await page.getByRole('link', { name: 'Dietas' }).first().click()
  await expect(page.getByText(/Vigente|Próxima/)).toBeVisible()

  // El plato nuevo trae sus pasos: se ven en su ficha y se editan desde ella en la biblioteca
  await page.goto('/mas/platos')
  await page.getByRole('link', { name: /Pollo al curry con arroz/ }).click()
  await expect(page.getByRole('heading', { name: 'Pollo al curry con arroz' })).toBeVisible()
  await expect(page.getByText('Sirve sobre el arroz basmati cocido.')).toBeVisible()
  await page.getByRole('link', { name: 'Editar plato' }).click()
  await expect(page.getByRole('textbox', { name: 'Paso 4' })).toHaveValue('Sirve sobre el arroz basmati cocido.')
  await page.getByRole('button', { name: 'Quitar paso 4' }).click()
  await page.getByRole('button', { name: 'Guardar', exact: true }).click()
  // Al guardar un plato ya guardado se vuelve a su ficha, ya sin el paso quitado.
  await expect(page.getByRole('heading', { name: 'Pollo al curry con arroz' })).toBeVisible()
  await expect(page.getByText('Sirve sobre el arroz basmati cocido.')).toHaveCount(0)
  await page.goto('/mas/dietas')

  // Reimportación: nada que revisar, el plato sale de la biblioteca
  await importFixture(page)
  await expect(page.getByText(/Platos nuevos/)).toHaveCount(0)
  await expect(page.getByText('Alimentos nuevos (1)')).toBeVisible()
  await page.getByRole('button', { name: /Así queda/ }).click()
  await expect(page.getByText('De tu biblioteca (5)')).toBeVisible()
  await expect(page.getByText(/Pollo al curry con arroz/)).toBeVisible()
  await expect(page.getByText(/Arroz con pollo y queso fresco/)).toBeVisible()
  await resolveMisspelledFood(page)
  await page.getByLabel('Empieza el').fill(SECOND_START)
  await page.getByRole('button', { name: 'Guardar y elegir las opciones' }).click()
  await expect(page.getByRole('heading', { name: 'Elige tus opciones' })).toBeVisible()
  await page.getByRole('link', { name: 'Dieta de ejemplo' }).click()

  await page.getByRole('link', { name: 'Dietas' }).first().click()
  await expect(page.getByText('2 dietas')).toBeVisible()

  // Borrar una dieta
  await page.getByRole('link', { name: /Dieta de ejemplo/ }).first().click()
  await page.getByRole('button', { name: 'Borrar dieta' }).click()
  await page.getByRole('button', { name: 'Borrar', exact: true }).click()
  await expect(page.getByText('1 dieta', { exact: true })).toBeVisible()
})

test('un plato que la dieta nombra y no existe se crea solo y se cambia por uno que ya tienes', async ({ page }, testInfo) => {
  const stamp = `${testInfo.project.name}-${Date.now()}`
  await signUp(page, `plato-falta+${stamp}@test.local`)
  await createHousehold(page, 'Casa de Daniel', 'Daniel')
  await page.getByRole('link', { name: 'Más', exact: true }).click()
  await page.getByRole('link', { name: 'Alimentos' }).click()
  await page.getByRole('button', { name: 'Cargar alimentos y platos' }).click()
  await expect(page.getByText('Pechuga de pollo')).toBeVisible()

  const json = JSON.stringify({
    version: 1,
    semanas: 1,
    comidas: [
      { comida: 'almuerzo', semana: 1, dia: 'lunes', opciones: [{ nombre: 'Revuelto', elementos: [{ plato: 'Revuelto E2E' }] }] },
    ],
  })
  await page.goto('/mas/dietas')
  await page.getByRole('link', { name: 'Importar dieta' }).first().click()
  await page.getByRole('button', { name: '¿Gemini no puede? Hazlo a mano' }).click()
  await page.getByLabel('JSON de la dieta').fill(json)
  await page.getByRole('button', { name: 'Revisar dieta' }).click()

  await expect(page.getByText('Platos nuevos (1)')).toBeVisible()
  await expect(page.getByText('Faltan los ingredientes')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Guardar y elegir las opciones' })).toBeVisible()

  await page.getByRole('button', { name: /Revuelto E2E/ }).click()
  await expect(page.getByRole('heading', { name: 'Plato de la dieta' })).toBeVisible()
  await pickOption(page, 'Usar uno que ya tengo', 'Lentejas con verduras y pollo')
  await page.getByRole('button', { name: 'Usar Lentejas con verduras y pollo' }).click()

  await expect(page.getByText(/Cambiados por otro/)).toBeVisible()
  await page.getByRole('button', { name: 'Guardar y elegir las opciones', exact: true }).click()
  await expect(page).toHaveURL(/\/mas\/dietas\/[0-9a-f-]{36}\/opciones$/)
})

test('un alimento sin datos se completa con Gemini desde la tarjeta de la revisión', async ({ page }, testInfo) => {
  // La búsqueda automática por nombre consulta el Open Food Facts real; si responde, rellena antes que el Gemini simulado.
  await page.route('https://world.openfoodfacts.org/**', (route) => route.abort())

  const stamp = `${testInfo.project.name}-${Date.now()}`
  await signUp(page, `datos-faltan+${stamp}@test.local`)
  await createHousehold(page, 'Casa de Daniel', 'Daniel')

  // Una dieta que usa «Kéfir» sin declararlo ni tenerlo en el catálogo: se crea vacío en la revisión.
  const json = JSON.stringify({
    version: 1,
    semanas: 1,
    comidas: [
      { comida: 'desayuno', semana: 1, dia: 'lunes', opciones: [{ nombre: 'Kéfir', elementos: [{ alimento: 'Kéfir', cantidad: 200 }] }] },
    ],
  })
  await page.goto('/mas/dietas')
  await page.getByRole('link', { name: 'Importar dieta' }).first().click()
  await page.getByRole('button', { name: '¿Gemini no puede? Hazlo a mano' }).click()
  await page.getByLabel('JSON de la dieta').fill(json)
  await page.getByRole('button', { name: 'Revisar dieta' }).click()

  await expect(page.getByRole('heading', { name: 'Completar los datos' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Guardar y elegir las opciones' })).toBeVisible()
  await page.getByRole('button', { name: /Completar con Gemini/ }).click()

  // Respuesta falsa de la función: Kéfir 61 kcal · 3,3 · 4 · 3,5.
  await expect(page.getByText(/Propuestos los macros de 1 alimento/)).toBeVisible({ timeout: 60_000 })
  await expect(page.getByText(/61 kcal/)).toBeVisible()
  await page.getByRole('button', { name: 'Guardar y elegir las opciones', exact: true }).click()
  await expect(page).toHaveURL(/\/mas\/dietas\/[0-9a-f-]{36}\/opciones$/)
})

test('un «o» de un elemento se importa como alternativa y se elige al terminar', async ({ page }, testInfo) => {
  const stamp = `${testInfo.project.name}-${Date.now()}`
  await signUp(page, `alternativas+${stamp}@test.local`)
  await createHousehold(page, 'Casa de Daniel', 'Daniel')
  await page.getByRole('link', { name: 'Más', exact: true }).click()
  await page.getByRole('link', { name: 'Alimentos' }).click()
  await page.getByRole('button', { name: 'Cargar alimentos y platos' }).click()
  await expect(page.getByText('Pechuga de pollo')).toBeVisible()

  const json = JSON.stringify({
    version: 1,
    semanas: 1,
    nombre: 'Dieta con o',
    comidas: [
      {
        comida: 'desayuno',
        opciones: [
          {
            nombre: 'Tostada',
            elementos: [
              { alimento: 'Kéfir', cantidad: 200, alternativas: [{ alimento: 'Yogur griego natural', cantidad: 125 }] },
              { alimento: 'Tomate' },
            ],
          },
        ],
      },
    ],
  })
  await page.goto('/mas/dietas')
  await page.getByRole('link', { name: 'Importar dieta' }).first().click()
  await page.getByRole('button', { name: '¿Gemini no puede? Hazlo a mano' }).click()
  await page.getByLabel('JSON de la dieta').fill(json)
  await page.getByRole('button', { name: 'Revisar dieta' }).click()
  await page.getByRole('button', { name: /Así queda/ }).click()
  await expect(page.getByText('Kéfir 200 g o Yogur griego natural 125 g')).toBeVisible()
  await page.getByRole('button', { name: 'Guardar y elegir las opciones', exact: true }).click()

  await expect(page.getByRole('heading', { name: 'Elige tus opciones' })).toBeVisible()
  await expect(page.getByRole('radio', { name: /Kéfir/ })).toBeChecked()
  await page.getByRole('radio', { name: /Yogur griego natural/ }).check()
  await page.getByRole('button', { name: 'Guardar opciones' }).click()
  await expect(page.getByText('Opciones guardadas.')).toBeVisible()
  await page.getByRole('link', { name: 'Volver a la dieta' }).click()
  await expect(page.getByText(/Yogur griego natural/)).toBeVisible()
  await expect(page.getByText(/Kéfir/)).toHaveCount(0)

  // «Sin leche» y «Sin café» son una elección: al volver no se propone el café con leche…
  await page.getByRole('link', { name: 'Elegir opciones' }).click()
  await pickOption(page, 'Leche', 'Sin leche')
  await pickOption(page, 'Café', 'Sin café')
  await page.getByRole('button', { name: 'Guardar opciones' }).click()
  await expect(page.getByText('Opciones guardadas.')).toBeVisible()
  await page.reload()
  await expectNoDrink(page)

  // …ni en la siguiente dieta que se importa.
  await page.goto('/mas/dietas/importar')
  await page.getByRole('button', { name: '¿Gemini no puede? Hazlo a mano' }).click()
  await page.getByLabel('JSON de la dieta').fill(json)
  await page.getByRole('button', { name: 'Revisar dieta' }).click()
  await page.getByLabel('Empieza el').fill(SECOND_START)
  await page.getByRole('button', { name: 'Guardar y elegir las opciones', exact: true }).click()
  await expectNoDrink(page)
})
