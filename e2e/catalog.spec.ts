import { expect, test } from '@playwright/test'
import { createHousehold, openManualFood, signUp, pickOption } from './helpers.js'

test('carga el catálogo, busca, abre un plato, crea y borra alimentos', async ({ page }, testInfo) => {
  const stamp = `${testInfo.project.name}-${Date.now()}`
  await signUp(page, `catalogo+${stamp}@test.local`)
  await createHousehold(page, 'Casa de Daniel', 'Daniel')

  // Catálogo vacío → carga inicial
  await page.getByRole('link', { name: 'Más', exact: true }).click()
  await page.getByRole('link', { name: 'Alimentos' }).click()
  await expect(page.getByText('Aún no tienes alimentos')).toBeVisible()
  await page.getByRole('button', { name: 'Cargar alimentos y platos' }).click()
  await expect(page.getByText('Pechuga de pollo')).toBeVisible()

  // Búsqueda sin acentos
  await page.getByLabel('Buscar').fill('platano')
  await expect(page.getByText('Plátano')).toBeVisible()
  await expect(page.getByText('Pechuga de pollo')).toHaveCount(0)

  // Platos: lentejas con su badge; al tocarlas se abre la ficha de lectura con la receta base por persona
  await page.goto('/mas/platos')
  const lentils = page.getByRole('link', { name: /Lentejas con verduras y pollo/ })
  await expect(lentils).toContainText('Tanda')
  await lentils.click()
  await expect(page.getByRole('heading', { name: 'Lentejas con verduras y pollo' })).toBeVisible()
  await expect(page.getByText('Receta base por persona')).toBeVisible()
  await expect(page.getByText('100 g')).toBeVisible()
  // Editar sigue a un toque desde la ficha.
  await page.getByRole('link', { name: 'Editar plato' }).click()
  await expect(page.getByRole('heading', { name: 'Editar plato' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Alimento Zanahoria' })).toHaveCount(1)
  await expect(page.getByRole('button', { name: 'Alimento Patata' })).not.toHaveCount(0)

  // Crear un alimento con unidad
  await page.goto('/mas/alimentos/nuevo')
  await openManualFood(page, 'Tofu')
  await page.getByRole('button', { name: 'Proteína' }).click()
  await page.getByLabel('Kcal').fill('76')
  await page.getByLabel('Proteína en gramos').fill('8')
  await page.getByLabel('Hidratos en gramos').fill('1,9')
  await page.getByLabel('Grasa en gramos').fill('4,8')
  await page.getByRole('group', { name: 'Dónde se guarda' }).getByRole('button', { name: 'Nevera' }).click()
  await page.getByRole('button', { name: 'Unidades', exact: true }).click()
  await page.getByRole('button', { name: 'Añadir unidad' }).click()
  await page.getByLabel('Nombre de la unidad').fill('bloque')
  await page.getByLabel('Gramos de la unidad').fill('200')
  await page.getByRole('button', { name: 'Añadir', exact: true }).click()
  await page.getByRole('button', { name: 'Guardar' }).click()
  await expect(page.getByRole('heading', { name: 'Alimentos' })).toBeVisible()
  await page.getByLabel('Buscar').fill('tofu')
  await expect(page.getByText('76 kcal')).toBeVisible()

  // Borrar un alimento usado en un plato → mensaje claro
  await page.getByLabel('Buscar').fill('pechuga')
  await page.getByRole('link', { name: /Pechuga de pollo/ }).click()
  await page.getByRole('button', { name: 'Borrar alimento' }).click()
  await page.getByRole('button', { name: 'Borrar', exact: true }).click()
  await expect(page.getByRole('alert')).toContainText('Lo usa algún plato')
})

test('crea un alimento a mitad del plato y escribe el rango en huevos', async ({ page }, testInfo) => {
  const stamp = `${testInfo.project.name}-${Date.now()}`
  await signUp(page, `crear-sin-salir+${stamp}@test.local`)
  await createHousehold(page, 'Casa de Daniel', 'Daniel')

  await page.goto('/mas/platos/nuevo')
  await page.getByLabel('Nombre').fill('Tortilla E2E')
  await page.getByRole('button', { name: 'Añadir ingrediente' }).click()
  await page.getByLabel('Papel').selectOption({ label: 'Proteína principal' })
  await pickOption(page, 'Alimento', 'Crear alimento nuevo…')

  // Sub-vista: el alimento se crea sin salir del plato.
  await expect(page.getByRole('heading', { name: 'Nuevo alimento' })).toBeVisible()
  await openManualFood(page, 'Huevo de prueba E2E')
  await page.getByLabel('Kcal').fill('140')
  await page.getByLabel('Proteína en gramos').fill('12')
  await page.getByLabel('Hidratos en gramos').fill('1')
  await page.getByLabel('Grasa en gramos').fill('10')
  await page.getByRole('button', { name: 'Unidades', exact: true }).click()
  await page.getByRole('button', { name: 'Añadir unidad' }).click()
  await page.getByLabel('Nombre de la unidad').fill('huevo')
  await page.getByLabel('Gramos de la unidad').fill('60')
  await page.getByRole('button', { name: 'Añadir', exact: true }).click()
  await page.getByRole('button', { name: 'Ración', exact: true }).click()
  await page.getByLabel('Se sirve en').selectOption('huevo')
  await page.getByRole('button', { name: 'Guardar y usar' }).click()

  // Vuelve al plato intacto y con el alimento elegido; el rango se escribe en huevos.
  await expect(page.getByLabel('Nombre')).toHaveValue('Tortilla E2E')
  await expect(page.getByRole('button', { name: 'Alimento Huevo de prueba E2E' })).toHaveCount(1)
  await expect(page.getByLabel('Rango por ración, en')).toBeVisible()
  await page.getByLabel('mín. (huevo)').fill('2')
  await page.getByLabel('máx. (huevo)').fill('3')
  await expect(page.getByText('≈ 120–180 g')).toBeVisible()
  await page.getByRole('button', { name: 'Guardar', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Platos' })).toBeVisible()

  // Reabrir: la ficha enseña el rango por ración guardado (120–180 g) y editar sigue 2–3 huevos.
  await page.getByRole('link', { name: /Tortilla E2E/ }).click()
  await expect(page.getByText('120–180 g')).toBeVisible()
  await page.getByRole('link', { name: 'Editar plato' }).click()
  await expect(page.getByLabel('mín. (huevo)')).toHaveValue('2')
  await expect(page.getByLabel('máx. (huevo)')).toHaveValue('3')
})

test('«Proponer con Gemini» rellena los macros de un alimento nuevo', async ({ page }, testInfo) => {
  const stamp = `${testInfo.project.name}-${Date.now()}`
  await signUp(page, `proponer+${stamp}@test.local`)
  await createHousehold(page, 'Casa de Daniel', 'Daniel')
  // La búsqueda automática no debe encontrar nada para que se ofrezca Gemini: Open Food Facts no se llama de verdad.
  await page.route('**/world.openfoodfacts.org/**', (route) =>
    route.fulfill({ status: 200, headers: { 'access-control-allow-origin': '*' }, json: { count: 0, products: [] } }),
  )

  await page.goto('/mas/alimentos/nuevo')
  // Sin nombre no sale; con él, va después de la búsqueda automática de macros y solo si esta no encuentra nada.
  await expect(page.getByRole('button', { name: /Proponer con Gemini/ })).toHaveCount(0)
  await openManualFood(page, 'Kéfir')
  await expect(page.getByRole('button', { name: /Proponer con Gemini/ })).toBeVisible({ timeout: 15_000 })
  await page.getByRole('button', { name: /Proponer con Gemini/ }).click()

  // Respuesta falsa de la función: Kéfir 61 kcal · 3,3 · 4 · 3,5.
  await expect(page.getByLabel('Kcal')).toHaveValue('61', { timeout: 60_000 })
  await expect(page.getByLabel('Proteína en gramos')).toHaveValue('3,3')
  await expect(page.getByText(/Propuestos los macros/)).toBeVisible()
  await expect(page.getByRole('button', { name: /Proponer con Gemini/ })).toHaveCount(0)
  // Se propone «Por envases» por su nombre: sin decir cómo es el envase no se guarda.
  await page.getByRole('button', { name: 'Guardar', exact: true }).click()
  await expect(page.getByLabel('Se llama')).toBeFocused()
  await page.getByLabel('Se llama').fill('botella')
  await page.getByLabel('Trae (g)').fill('500')
  await page.getByRole('button', { name: 'Guardar', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Alimentos' })).toBeVisible()
  await expect(page.getByRole('link', { name: /Kéfir/ })).toBeVisible()
})
