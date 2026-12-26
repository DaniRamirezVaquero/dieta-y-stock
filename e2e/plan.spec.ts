import { expect, test, type Page } from '@playwright/test'
import { createHousehold, currentMonday, importDietStartingToday, pickOption, signUp } from './helpers.js'

const dayButton = (page: Page, weekday: string) => page.getByRole('button', { name: new RegExp(`^${weekday}`) })
// El «⋯» de la cabecera de Plan lleva a la pantalla «Semana» con esa herramienta abierta.
const openWeekTool = async (page: Page, tool: string) => {
  await page.getByRole('button', { name: 'Más acciones del plan' }).click()
  await page.getByRole('menuitem', { name: tool }).click()
  await expect(page.getByRole('heading', { level: 1, name: 'Semana' })).toBeVisible()
}
const mealCard = (page: Page, meal: string) =>
  page.locator('[data-slot=card]').filter({ has: page.getByRole('heading', { name: meal, exact: true }) })

// El chip de «fuera» (solo si alguien falta) se llama como su resumen y despliega los interruptores; sin nadie fuera,
// se abren desde el «⋯» de la comida.
const awayChip = (page: Page, meal: string) => mealCard(page, meal).getByRole('button', { name: /(en casa|fuera)$/i })

test('planifica una semana: opciones, fuera, tanda, copiar y deshacer', async ({ page }, testInfo) => {
  const stamp = `${testInfo.project.name}-${Date.now()}`
  // Lunes por la mañana: lo ya pasado no se propone para tanda ni se copia, así que la prueba no depende del día.
  await page.clock.setFixedTime(new Date(`${currentMonday()}T09:00:00`))
  await signUp(page, `plan+${stamp}@test.local`)
  await createHousehold(page, 'Casa de Daniel', 'Daniel')

  await page.getByRole('link', { name: 'Más' }).click()
  await page.getByRole('link', { name: 'Alimentos' }).click()
  await page.getByRole('button', { name: 'Cargar alimentos y platos' }).click()
  await expect(page.getByText('Pechuga de pollo')).toBeVisible()

  await importDietStartingToday(page, currentMonday())

  // 1. La semana muestra la dieta vigente
  await page.getByRole('link', { name: 'Plan', exact: true }).click()

  // 2. El lunes: almuerzo con el curry y desayuno con yogur
  await dayButton(page, 'Lunes').click()
  await page.getByRole('group', { name: /^Almuerzo del Lunes/ }).getByRole('radio', { name: /^Pollo al curry con arroz/ }).check()
  await page.getByRole('group', { name: /^Desayuno del Lunes/ }).getByRole('radio', { name: /^Yogur con plátano/ }).check()

  // 3. El curry sale cinco veces: una propuesta de tanda
  await expect(page.getByText(/Sale 5 veces/)).toBeVisible()

  // 4. El miércoles Daniel cena fuera: esa comida deja de tener raciones
  await dayButton(page, 'Miércoles').click()
  await mealCard(page, 'Cena').getByRole('button', { name: /^Más acciones: cena/ }).click()
  await page.getByRole('menuitem', { name: 'Quién está fuera' }).click()
  await mealCard(page, 'Cena').getByRole('checkbox', { name: 'Daniel fuera' }).check()
  await expect(awayChip(page, 'Cena')).toHaveText('Daniel fuera')
  await expect(page.getByText(/Sale 4 veces/)).toBeVisible()

  // 5. Preparar y guardar la tanda
  await page.getByRole('button', { name: /^Preparar tanda de/ }).click()
  await expect(page).toHaveURL(/tanda=/)
  await expect(page.getByRole('heading', { name: 'Tanda de Pollo al curry con arroz' })).toBeVisible()
  await expect(page.getByText('4 raciones', { exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'Guardar tanda' }).click()
  await expect(page.getByRole('heading', { name: 'Tandas de la semana' })).toBeVisible()
  await expect(page.getByText(/Se cocina el lunes/)).toBeVisible()
  await dayButton(page, 'Lunes').click()
  await expect(mealCard(page, 'Almuerzo').getByText('Tanda', { exact: true })).toBeVisible()

  // 6. Todo persiste al recargar
  await page.reload()
  await expect(page.getByText(/Se cocina el lunes/)).toBeVisible()
  await dayButton(page, 'Lunes').click()
  await expect(page.getByRole('radio', { name: /^Yogur con plátano/ })).toBeChecked()
  await dayButton(page, 'Miércoles').click()
  await expect(awayChip(page, 'Cena')).toHaveText('Daniel fuera')
  await awayChip(page, 'Cena').click()
  await expect(mealCard(page, 'Cena').getByRole('checkbox', { name: 'Daniel fuera' })).toBeChecked()

  // 6b. «Hoy» de ese lunes enseña lo elegido en el plan, no la primera opción
  await page.goto(`/?dia=${currentMonday()}`)
  // Solo se despliega la comida de «Ahora» (según la hora): se despliegan todas.
  await expect(page.locator('article').first()).toBeVisible()
  const toggles = page.locator('article button[aria-expanded="false"]:not([aria-haspopup])').filter({ hasNotText: /^Cambiar/ })
  while ((await toggles.count()) > 0) await toggles.first().click()
  await expect(page.getByRole('heading', { level: 2, name: 'Yogur con plátano' })).toBeVisible()
  await expect(page.getByRole('heading', { level: 2, name: 'Pollo al curry con arroz' })).toBeVisible()
  await page.goBack()

  // 7. Copiar a la semana siguiente (solo los bloques que coinciden: el desayuno de todos los días)
  await page.getByRole('button', { name: 'Semana siguiente' }).click()
  await openWeekTool(page, 'Copiar de otra semana')
  await page.getByRole('button', { name: 'Copiar elecciones' }).click()
  await expect(page.getByText(/Copiada/)).toBeVisible()
  await page.goBack()
  await dayButton(page, 'Lunes').click()
  await expect(page.getByRole('radio', { name: /^Yogur con plátano/ })).toBeChecked()
  await expect(awayChip(page, 'Desayuno')).toHaveCount(0)

  // 8. Deshacer la tanda vuelve a proponerla
  await page.getByRole('button', { name: 'Semana anterior' }).click()
  await page.getByRole('button', { name: /^Deshacer tanda de/ }).click()
  await expect(page.getByRole('button', { name: /^Preparar tanda de/ })).toBeVisible()
})

test('elige la semana de la dieta para retomarla y las siguientes siguen el orden', async ({ page }, testInfo) => {
  const stamp = `${testInfo.project.name}-${Date.now()}`
  await signUp(page, `semana+${stamp}@test.local`)
  await createHousehold(page, 'Casa de Daniel', 'Daniel')
  await page.getByRole('link', { name: 'Más' }).click()
  await page.getByRole('link', { name: 'Alimentos' }).click()
  await page.getByRole('button', { name: 'Cargar alimentos y platos' }).click()
  await expect(page.getByText('Pechuga de pollo')).toBeVisible()
  // La dieta de ejemplo tiene 2 semanas: empieza esta semana, así que esta es la 1 y la siguiente la 2.
  await importDietStartingToday(page, currentMonday())

  // La semana de rotación se lee en el resumen de «Semana de la dieta» (pantalla «Semana»).
  const rotation = (week: number) => page.getByText(`Va por la ${week} de 2`)
  await page.getByRole('link', { name: 'Plan', exact: true }).click()
  await openWeekTool(page, 'Semana de la dieta')
  await expect(rotation(1)).toBeVisible()
  await page.goBack()
  await page.getByRole('button', { name: 'Semana siguiente' }).click()

  // Se retoma en la semana 1: lo que viene a partir de aquí sigue el orden desde ahí
  await openWeekTool(page, 'Semana de la dieta')
  await expect(rotation(2)).toBeVisible()
  await expect(page.getByRole('button', { name: 'Volver al orden normal' })).toHaveCount(0)
  await page.getByRole('combobox', { name: 'Semana de la dieta' }).selectOption('1')
  await expect(page.getByRole('status').filter({ hasText: 'va por la semana 1' })).toHaveText(
    /^A partir de la semana del .+, «Dieta de ejemplo · [^»]+» va por la semana 1\.$/,
  )
  await expect(rotation(1)).toBeVisible()
  await page.goBack()
  await page.getByRole('button', { name: 'Semana siguiente' }).click()
  await openWeekTool(page, 'Semana de la dieta')
  await expect(rotation(2)).toBeVisible()
  await page.goBack()

  // Volver al orden normal quita el cambio: la semana retomada recupera la 2 y la siguiente vuelve a ser la 1
  await page.getByRole('button', { name: 'Semana anterior' }).click()
  // La herramienta no recuerda que estaba abierta: se llega a ella otra vez desde el menú.
  await openWeekTool(page, 'Semana de la dieta')
  await expect(rotation(1)).toBeVisible()
  await page.getByRole('button', { name: 'Volver al orden normal' }).click()
  await expect(page.getByRole('status').filter({ hasText: 'vuelve a su orden normal' })).toBeVisible()
  await expect(rotation(2)).toBeVisible()
  await page.goBack()
  await page.getByRole('button', { name: 'Semana siguiente' }).click()
  await openWeekTool(page, 'Semana de la dieta')
  await expect(rotation(1)).toBeVisible()
})

test('añade una opción propia, queda elegida y se puede elegir otro día', async ({ page }, testInfo) => {
  const stamp = `${testInfo.project.name}-${Date.now()}`
  // Lunes por la mañana: un día que ya pasó se ve de solo lectura.
  await page.clock.setFixedTime(new Date(`${currentMonday()}T09:00:00`))
  await signUp(page, `propia+${stamp}@test.local`)
  await createHousehold(page, 'Casa de Daniel', 'Daniel')
  await page.getByRole('link', { name: 'Más' }).click()
  await page.getByRole('link', { name: 'Alimentos' }).click()
  await page.getByRole('button', { name: 'Cargar alimentos y platos' }).click()
  await expect(page.getByText('Pechuga de pollo')).toBeVisible()
  await importDietStartingToday(page, currentMonday())

  await page.getByRole('link', { name: 'Plan', exact: true }).click()
  await dayButton(page, 'Lunes').click()
  await page.getByRole('button', { name: /^Más acciones: desayuno del lunes/ }).click()
  await page.getByRole('menuitem', { name: 'Añadir opción' }).click()
  await expect(page.getByRole('heading', { name: 'Nueva opción' })).toBeVisible()
  await page.getByLabel('Nombre', { exact: true }).fill('Pollo de desayuno')
  await page.getByRole('button', { name: 'Alimento suelto' }).click()
  await pickOption(page, 'Alimento 1', 'Pechuga de pollo')
  await page.getByLabel('Cantidad').fill('40')
  await page.getByRole('button', { name: 'Añadir opción', exact: true }).click()

  const breakfast = mealCard(page, 'Desayuno')
  await expect(page.getByText(/añadida y elegida/)).toBeVisible()
  await expect(breakfast.getByRole('radio', { name: /^Pollo de desayuno/ })).toBeChecked()
  await expect(breakfast.getByText('Propia', { exact: true })).toBeVisible()

  // Otro día la ofrece, sin elegirla; y sobrevive a recargar.
  await page.reload()
  await dayButton(page, 'Martes').click()
  await expect(breakfast.getByRole('radio', { name: /^Pollo de desayuno/ })).not.toBeChecked()
})

test('los desayunos marcados se turnan solos y «Cambiar desayuno» guarda o vuelve al turno', async ({ page }, testInfo) => {
  const stamp = `${testInfo.project.name}-${Date.now()}`
  // Lunes por la mañana: un día que ya pasó se ve de solo lectura.
  await page.clock.setFixedTime(new Date(`${currentMonday()}T09:00:00`))
  await signUp(page, `turno+${stamp}@test.local`)
  await createHousehold(page, 'Casa de Daniel', 'Daniel')
  await page.getByRole('link', { name: 'Más' }).click()
  await page.getByRole('link', { name: 'Alimentos' }).click()
  await page.getByRole('button', { name: 'Cargar alimentos y platos' }).click()
  await expect(page.getByText('Pechuga de pollo')).toBeVisible()
  // La dieta de ejemplo marca tres desayunos: el lunes de inicio toca el primero, el martes el segundo.
  await importDietStartingToday(page, currentMonday())

  // Plan: el martes toca el segundo por turno, sin haber elegido nada
  await page.getByRole('link', { name: 'Plan', exact: true }).click()
  await dayButton(page, 'Martes').click()
  const breakfast = page.getByRole('group', { name: /^Desayuno del Martes/ })
  await expect(breakfast.getByRole('radio', { name: /^Yogur con avena/ })).toBeChecked()
  await expect(page.getByText('Por turno: hoy toca esta. Si eliges otra, cambia solo este día.').first()).toBeVisible()

  // Hoy (el lunes): toca la primera; «Cambiar desayuno» pone otra solo ese día
  const unfold = async () => {
    await expect(page.locator('article').first()).toBeVisible()
    // «Cambiar …» también lleva aria-expanded: solo las cabeceras de comida.
    const toggles = page
      .locator('article button[aria-expanded="false"]:not([aria-haspopup])')
      .filter({ hasNotText: /^Cambiar/ })
    while ((await toggles.count()) > 0) await toggles.first().click()
  }
  await page.goto(`/?dia=${currentMonday()}&vista=casa`)
  await unfold()
  await expect(page.getByRole('heading', { level: 2, name: 'Tostada integral con tomate y pavo' })).toBeVisible()
  await page.getByRole('button', { name: 'Cambiar desayuno' }).click()
  await page.getByRole('group', { name: 'Desayuno de hoy' }).getByRole('button', { name: /^Yogur con plátano/ }).click()
  await unfold()
  await expect(page.getByRole('heading', { level: 2, name: 'Yogur con plátano' })).toBeVisible()

  // Persiste, y en Plan se ve como elegida a mano con su «Volver al turno»
  await page.reload()
  await unfold()
  await expect(page.getByRole('heading', { level: 2, name: 'Yogur con plátano' })).toBeVisible()
  await page.getByRole('link', { name: 'Plan', exact: true }).click()
  await dayButton(page, 'Lunes').click()
  await expect(page.getByText('Elegida para este día.')).toBeVisible()
  await page.getByRole('button', { name: /^Volver al turno/ }).click()
  await expect(page.getByText('Por turno: hoy toca esta. Si eliges otra, cambia solo este día.').first()).toBeVisible()
  await expect(page.getByRole('radio', { name: /^Tostada integral/ })).toBeChecked()
})

test('«Para la nevera» enseña la semana que se está viendo en «Plan»', async ({ page }, testInfo) => {
  const stamp = `${testInfo.project.name}-${Date.now()}`
  await signUp(page, `nevera+${stamp}@test.local`)
  await createHousehold(page, 'Casa de Daniel', 'Daniel')
  await page.getByRole('link', { name: 'Más' }).click()
  await page.getByRole('link', { name: 'Alimentos' }).click()
  await page.getByRole('button', { name: 'Cargar alimentos y platos' }).click()
  await expect(page.getByText('Pechuga de pollo')).toBeVisible()
  await importDietStartingToday(page, currentMonday())

  await page.getByRole('link', { name: 'Plan', exact: true }).click()
  await page.getByRole('link', { name: 'Nevera' }).click()
  await expect(page).toHaveURL(new RegExp(`/plan/imprimir\\?semana=${currentMonday()}`))
  await expect(page.getByRole('heading', { name: 'Para la nevera' })).toBeVisible()
  const table = page.getByRole('table')
  await expect(table.getByRole('columnheader', { name: 'Almuerzo' })).toBeVisible()
  await expect(table.getByRole('row')).toHaveCount(8)
  await expect(page.getByRole('button', { name: 'Imprimir o guardar en PDF' })).toBeEnabled()

  // Al imprimir solo queda la hoja: ni la navegación ni la pantalla.
  await page.emulateMedia({ media: 'print' })
  await expect(page.getByRole('heading', { name: 'Qué comemos esta semana' })).toBeVisible()
  await expect(page.getByRole('navigation', { name: 'Principal' })).toBeHidden()
  await expect(page.getByRole('heading', { name: 'Para la nevera' })).toBeHidden()
})
