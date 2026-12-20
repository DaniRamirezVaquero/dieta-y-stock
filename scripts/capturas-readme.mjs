// Capturas del README con datos ficticios, sin tocar producción ni necesitar Supabase local.
//
// Cómo: levanta Vite con una URL de Supabase falsa e intercepta sus peticiones en el navegador
// (Playwright `route`), respondiendo con filas inventadas de una casa de ejemplo (Alex y Sam).
// La app real renderiza sus pantallas con esos datos; no hay datos reales en ninguna captura.
//
// Uso:  node scripts/capturas-readme.mjs   (requiere `npm ci` y el Chromium de Playwright:
//        npx playwright install chromium)
// Salida: docs/assets/*.png (390×844, claro; Hoy también en oscuro).
import { spawn } from 'node:child_process'
import { mkdir, readFile } from 'node:fs/promises'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { chromium } from 'playwright-core'

const PORT = 5199
const OUT = new URL('../docs/assets/', import.meta.url).pathname

const ALEX = '00000000-0000-4000-8000-000000000001'
const SAM = '00000000-0000-4000-8000-000000000002'
const HID = '00000000-0000-4000-8000-0000000000aa'

const iso = (offsetDays) => {
  const d = new Date()
  d.setDate(d.getDate() + offsetDays)
  return d.toISOString().slice(0, 10)
}
const monday = () => {
  const d = new Date()
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7))
  return d.toISOString().slice(0, 10)
}

// --- Catálogo ficticio -------------------------------------------------------
const food = (id, name, category, kcal, protein, carbs, fat, extra = {}) => ({
  id, name, category, kcal_100g: kcal, protein_100g: protein, carbs_100g: carbs, fat_100g: fat,
  default_store: 'mercadona', default_location: 'fridge', is_pantry_staple: false, keeping: 'fresh',
  stock_mode: 'weighed', open_days: null, thaw_needed: false, thaw_yield: null, opened_location: null,
  is_household: false, household_unit: null, max_serving_g: null, main_kind: null, portion_step_g: 10,
  portion_unit_id: null, purchase_step_g: null, purchase_unit_id: null, open_unit_id: null,
  mercadona_product_id: null, mercadona_products: null, food_products: [], food_units: [], ...extra,
})
const FOODS = [
  food('f-avena', 'Copos de avena', 'other', 370, 13, 60, 7, { default_location: 'pantry', keeping: 'keeps' }),
  food('f-platano', 'Plátano', 'fruit', 89, 1.1, 23, 0.3, { default_location: 'pantry' }),
  food('f-pan', 'Pan integral', 'other', 247, 13, 41, 3.4, { default_location: 'pantry' }),
  food('f-huevo', 'Huevo', 'protein', 143, 13, 1.1, 9.5, { main_kind: 'egg', food_units: [{ id: 'u-huevo', name: 'ud', grams: 60 }] }),
  food('f-pollo', 'Pechuga de pollo', 'protein', 110, 23, 0, 1.5, { main_kind: 'lean', thaw_needed: true, purchase_step_g: 100 }),
  food('f-salmon', 'Salmón', 'protein', 208, 20, 0, 13, { main_kind: 'fatty', thaw_needed: true }),
  food('f-arroz', 'Arroz', 'other', 360, 7, 80, 0.6, { default_location: 'pantry', keeping: 'keeps', main_kind: 'dry_carb' }),
  food('f-patata', 'Patata', 'vegetable', 77, 2, 17, 0.1, { default_location: 'pantry', main_kind: 'tuber' }),
  food('f-lentejas', 'Lentejas', 'other', 352, 25, 60, 1, { default_location: 'pantry', keeping: 'keeps', main_kind: 'dry_carb' }),
  food('f-yogur', 'Yogur alto en proteínas', 'dairy', 57, 10, 3.5, 0.2),
  food('f-manzana', 'Manzana', 'fruit', 52, 0.3, 14, 0.2, { default_location: 'pantry' }),
  food('f-nueces', 'Nueces', 'other', 654, 15, 14, 65, { default_location: 'pantry', keeping: 'keeps' }),
  food('f-leche', 'Leche semidesnatada', 'dairy', 47, 3.1, 4.7, 1.6, { stock_mode: 'by_pack', food_units: [{ id: 'u-brik', name: 'brik', grams: 1000 }] }),
  food('f-cafe', 'Café', 'other', 2, 0.3, 0, 0, { default_location: 'pantry', keeping: 'keeps', is_pantry_staple: true }),
  food('f-verdura', 'Verduras variadas', 'vegetable', 35, 2, 5, 0.3),
  food('f-aceite', 'Aceite de oliva virgen extra', 'other', 884, 0, 0, 100, { default_location: 'pantry', keeping: 'keeps', is_pantry_staple: true }),
]
const byName = Object.fromEntries(FOODS.map((f) => [f.name, f]))

const ingredient = (foodName, role, amount, extra = {}) => ({
  id: `i-${foodName}-${role}`, food_id: byName[foodName].id, role, amount, unit_id: null, basis: null,
  counts_kcal: true, share_pct: 100, min_amount: null, max_amount: null, prep: null, position: 0,
  foods: { name: foodName }, food_units: null, ...extra,
})
const dish = (id, name, ingredients) => ({
  id, name, batch_friendly: true, fixed_proportion: false, reference_g: null, total_min_g: null,
  total_max_g: null, fridge_days: 3, steps: [], dish_ingredients: ingredients.map((ing, i) => ({ ...ing, position: i })),
})
const DISHES = [
  dish('d-lentejas', 'Lentejas con verduras y pollo', [
    ingredient('Lentejas', 'main_carb', null), ingredient('Pechuga de pollo', 'main_protein', null),
    ingredient('Verduras variadas', 'peripheral', 150, { counts_kcal: false }),
    ingredient('Aceite de oliva virgen extra', 'staple', 10),
  ]),
  dish('d-salmon', 'Salmón a la plancha con patatas', [
    ingredient('Salmón', 'main_protein', null), ingredient('Patata', 'main_carb', null),
    ingredient('Verduras variadas', 'peripheral', 150, { counts_kcal: false }),
  ]),
  dish('d-arroz', 'Arroz con pollo y verduras', [
    ingredient('Arroz', 'main_carb', null), ingredient('Pechuga de pollo', 'main_protein', null),
    ingredient('Verduras variadas', 'peripheral', 150, { counts_kcal: false }),
    ingredient('Aceite de oliva virgen extra', 'staple', 10),
  ]),
]

const item = (position, ref, amount = null) => ({
  id: `it-${ref}-${position}`, position, amount,
  dish_id: ref.startsWith('d-') ? ref : null, food_id: ref.startsWith('f-') ? ref : null,
  alt_group: null, selected: true,
  dishes: ref.startsWith('d-') ? { name: DISHES.find((d) => d.id === ref).name } : null,
  foods: ref.startsWith('f-') ? { name: FOODS.find((f) => f.id === ref).name } : null,
  food_units: null,
})
const option = (id, position, name, items) => ({
  id, position, name, description: null, selected: true, is_own: false, own_option_id: null,
  diet_option_items: items,
})
const slot = (meal, options) => ({ id: `s-${meal}`, meal, week: null, weekday: null, is_free: false, diet_options: options })
const DIET = {
  id: 'diet-1', name: 'Dieta de ejemplo', starts_on: iso(-56), first_meal: 'breakfast', rotation_weeks: 1,
  diet_week_shifts: [], breakfast_coffee_food_id: 'f-cafe', breakfast_milk_food_id: 'f-leche',
  breakfast_milk_g: 150, breakfast_drink_chosen: true,
  coffee: { name: 'Café' }, milk: { name: 'Leche semidesnatada' },
  diet_slots: [
    slot('breakfast', [
      option('o-des-1', 0, 'Avena con plátano', [item(0, 'f-avena', 50), item(1, 'f-platano', 120)]),
      option('o-des-2', 1, 'Tostadas con huevo', [item(0, 'f-pan', 60), item(1, 'f-huevo', 120)]),
    ]),
    slot('mid_morning', [
      option('o-med-1', 0, 'Manzana', [item(0, 'f-manzana', 150)]),
    ]),
    slot('lunch', [
      option('o-alm-1', 0, 'Lentejas con verduras y pollo', [item(0, 'd-lentejas')]),
      option('o-alm-2', 1, 'Arroz con pollo y verduras', [item(0, 'd-arroz')]),
    ]),
    slot('snack', [
      option('o-mer-1', 0, 'Yogur con nueces', [item(0, 'f-yogur', 200), item(1, 'f-nueces', 20)]),
      option('o-mer-2', 1, 'Manzana y nueces', [item(0, 'f-manzana', 150), item(1, 'f-nueces', 20)]),
    ]),
    slot('dinner', [
      option('o-cen-1', 0, 'Salmón a la plancha con patatas', [item(0, 'd-salmon')]),
      option('o-cen-2', 1, 'Arroz con pollo y verduras', [item(0, 'd-arroz')]),
    ]),
  ],
}

const profile = (user_id, sex, birth_date, height_cm, goal, pct) => ({
  user_id, sex, birth_date, height_cm, activity_level: 'moderate', use_health_activity: false, goal,
  goal_adjustment_pct: pct, protein_g_per_kg: 1.6, protein_min_g_per_kg: 1.2, fat_g_per_kg: 0.8,
  lunch_share_pct: 40, shake_enabled: false, shake_meal: 'snack', shake_food_id: null,
  shake_replaces_meal: false, next_review_on: iso(10), kcal_correction: 0, kcal_correction_on: null,
  kcal_proposal_on: null,
})
const measurement = (user_id, daysAgo, weight, fat) => {
  const t = Math.min(daysAgo, 56) / 56 // 0 hoy, 1 hace ocho semanas
  const r1 = (n) => Math.round(n * 10) / 10
  return {
    id: `m-${user_id}-${daysAgo}`, user_id, measured_on: iso(-daysAgo), source: 'tanita', weight_kg: weight,
    body_fat_pct: fat, muscle_mass_kg: r1(61.8 - t * 0.4), bone_mass_kg: 3.1,
    water_pct: r1(56.2 - t * 1.4), visceral_fat: Math.round(6 + t * 3),
    device_bmr_kcal: Math.round(1790 - t * 45), waist_cm: r1(81.5 + t * 6.5), hip_cm: r1(95 + t * 3),
    chest_cm: r1(103 + t * 1.5), biceps_right_cm: r1(37.4 - t * 0.4), biceps_left_cm: r1(36.8 - t * 0.4),
    quad_right_cm: r1(57.5 + t * 1), quad_left_cm: r1(56.5 + t * 1), glute_cm: r1(99 + t * 3), notes: null,
  }
}
// Pesajes casi diarios durante ocho semanas: tendencia clara a la baja con la
// variación diaria normal (agua, sal, hora), no una recta de laboratorio.
const weighIns = (user_id, startKg, endKg, startFat, endFat, seed) =>
  Array.from({ length: 57 }, (_, i) => {
    const daysAgo = 56 - i
    if (daysAgo % 9 === 4) return null // algún día sin pesarse
    const base = startKg + (endKg - startKg) * (i / 56)
    const wobble = Math.sin(i * 1.7 + seed) * 0.28 + Math.sin(i * 0.53 + seed * 2) * 0.18
    const fat = startFat + (endFat - startFat) * (i / 56) + Math.sin(i * 1.3 + seed) * 0.25
    return measurement(user_id, daysAgo, Math.round((base + wobble) * 10) / 10, Math.round(fat * 10) / 10)
  }).filter(Boolean)
const stockRow = (id, foodId, location, quantity, extra = {}) => ({
  id, food_id: foodId, dish_id: null, location, opened_on: null, list_week: null,
  created_at: new Date().toISOString(), quantity, pack_no: null, pack_meal_date: null,
  pack_meal: null, pack_cut: null, ...extra,
})

const TABLES = {
  household_members: (url) =>
    url.searchParams.has('user_id')
      ? [{ household_id: HID, role: 'admin', display_name: 'Alex', households: { name: 'Casa de ejemplo' } }]
      : [
          { user_id: ALEX, role: 'admin', display_name: 'Alex', color: 'p1' },
          { user_id: SAM, role: 'viewer', display_name: 'Sam', color: 'p2' },
        ],
  person_profiles: () => [
    profile(ALEX, 'male', '1994-05-10', 178, 'lose_fat', -15),
    profile(SAM, 'female', '1996-03-02', 165, 'maintain', 0),
  ],
  // La app filtra por persona en la consulta; el mock hace lo mismo con el parámetro.
  body_measurements: (url) => {
    const all = [
      ...weighIns(ALEX, 85.6, 82.0, 22.6, 20.1, 1),
      ...weighIns(SAM, 63.1, 60.8, 28.6, 26.4, 4),
    ]
    const who = url.searchParams.get('user_id')?.replace('eq.', '')
    return who ? all.filter((m) => m.user_id === who) : all
  },
  diets: () => [DIET],
  foods: () => FOODS,
  dishes: () => DISHES,
  stock_levels: () => [
    stockRow('st-1', 'f-pollo', 'fridge', 200, { opened_on: iso(-1) }),
    stockRow('st-2', 'f-huevo', 'fridge', 240),
    stockRow('st-3', 'f-yogur', 'fridge', 100),
    stockRow('st-4', 'f-leche', 'fridge', 500),
    stockRow('st-5', 'f-arroz', 'pantry', 400),
    stockRow('st-6', 'f-lentejas', 'pantry', 200),
    stockRow('st-7', 'f-patata', 'pantry', 500),
    stockRow('st-8', 'f-salmon', 'freezer', 180),
    stockRow('st-9', 'f-avena', 'pantry', 150),
    stockRow('st-10', 'f-platano', 'pantry', 240),
    stockRow('st-11', 'f-verdura', 'fridge', 300),
    stockRow('st-12', 'f-nueces', 'pantry', 80),
    stockRow('st-13', 'f-pan', 'pantry', 120),
    stockRow('st-14', 'f-manzana', 'pantry', 300),
    stockRow('st-15', 'f-pollo', 'freezer', 300, { pack_no: 1, pack_meal_date: iso(2), pack_meal: 'lunch', pack_cut: 'filetes' }),
    stockRow('st-18', 'f-cafe', 'pantry', 500),
    stockRow('st-19', 'f-aceite', 'pantry', 750),
  ],
  meal_confirmations: () => [
    // Días anteriores ya confirmados: que Hoy no enseñe una pila de pendientes.
    ...Array.from({ length: 28 }, (_, i) => i + 1).flatMap((daysAgo) =>
      ['breakfast', 'mid_morning', 'lunch', 'snack', 'dinner'].map((meal) => ({
        plan_date: iso(-daysAgo), meal, missing: false,
        meal_logs: [ALEX, SAM].map((user_id) => ({
          user_id, status: 'eaten', away_size: null, kcal: 500, protein_g: 35, carbs_g: 55,
          fat_g: 15, from_plan: true, option_id: null, description: null, auto_confirmed: false,
        })),
      })),
    ),
    ...['mid_morning', 'lunch'].map((meal) => ({
      plan_date: iso(0), meal, missing: false,
      meal_logs: [ALEX, SAM].map((user_id) => ({
        user_id, status: 'eaten', away_size: null,
        kcal: meal === 'lunch' ? (user_id === ALEX ? 780 : 610) : 140,
        protein_g: meal === 'lunch' ? (user_id === ALEX ? 62 : 48) : 1,
        carbs_g: meal === 'lunch' ? (user_id === ALEX ? 84 : 66) : 32,
        fat_g: meal === 'lunch' ? (user_id === ALEX ? 18 : 14) : 0,
        from_plan: true, option_id: meal === 'lunch' ? 'o-alm-1' : 'o-med-1',
        description: null, auto_confirmed: false,
      })),
    })),
    {
      plan_date: iso(0), meal: 'breakfast', missing: false,
      meal_logs: [
        { user_id: ALEX, status: 'eaten', away_size: null, kcal: 420, protein_g: 18, carbs_g: 62, fat_g: 10, from_plan: true, option_id: 'o-des-1', description: null, auto_confirmed: false },
        { user_id: SAM, status: 'eaten', away_size: null, kcal: 380, protein_g: 16, carbs_g: 56, fat_g: 9, from_plan: true, option_id: 'o-des-1', description: null, auto_confirmed: false },
      ],
    },
  ],
  households: () => [{ shopping_margin_pct: 10 }],
}


// --- Imágenes de producto estilo anuncio ------------------------------------
// Marco de móvil sobre fondo Táper con titular corto por pantalla, y un GIF
// recorriéndolas. Se componen en el navegador desde las capturas crudas.
const PRODUCT = [
  ['hoy.png', 'producto-hoy.png', 'Qué toca comer hoy', 'Macros de cada persona, sin hacer cuentas', '#0F1411', '#7CC79C', '#F3F5EF'],
  ['plan.png', 'producto-plan.png', 'La semana, repartida', 'Opciones por comida para toda la casa', '#F3F5EF', '#2F6B4F', '#0F1411'],
  ['compra.png', 'producto-compra.png', 'La compra se hace sola', 'Del plan menos lo que ya hay en casa', '#0F1411', '#7CC79C', '#F3F5EF'],
  ['stock.png', 'producto-stock.png', 'Despensa bajo control', 'Nevera, congelador y despensa en un vistazo', '#F3F5EF', '#2F6B4F', '#0F1411'],
  ['progreso.png', 'producto-progreso.png', 'Progreso que se ve', 'Peso, medidas y tendencia por persona', '#0F1411', '#7CC79C', '#F3F5EF'],
  ['hoy-oscuro.png', 'producto-hoy-oscuro.png', 'También de noche', 'Tema oscuro para la cocina a deshora', '#0F1411', '#7CC79C', '#F3F5EF'],
]
async function composeProduct(browser) {
  for (const [src, out, title, sub, bg, accent, fg] of PRODUCT) {
    const img = (await readFile(`${OUT}${src}`)).toString('base64')
    const page = await browser.newPage({ viewport: { width: 1080, height: 1350 } })
    await page.setContent(`<!doctype html><html><head><meta charset="utf-8"><style>
      *{margin:0;box-sizing:border-box;font-family:system-ui,-apple-system,'Segoe UI',sans-serif}
      body{background:${bg};color:${fg};width:1080px;height:1350px;overflow:hidden;position:relative}
      .glow{position:absolute;width:900px;height:900px;border-radius:50%;background:${accent};opacity:.16;filter:blur(140px);top:-320px;right:-260px}
      h1{font-size:76px;font-weight:800;letter-spacing:-2px;line-height:1.02;padding:84px 90px 0}
      p{font-size:34px;opacity:.72;padding:22px 90px 0;font-weight:500}
      .bar{width:96px;height:10px;border-radius:5px;background:${accent};margin:36px 90px 0}
      .phone{position:absolute;left:50%;transform:translateX(-50%);top:395px;width:565px;border-radius:64px;
        border:14px solid ${fg === '#F3F5EF' ? '#232b26' : '#d8ddd2'};overflow:hidden;
        box-shadow:0 50px 110px rgba(0,0,0,.38)}
      .phone img{display:block;width:100%}
      .brand{position:absolute;bottom:44px;left:0;right:0;text-align:center;font-size:30px;font-weight:700;letter-spacing:6px;opacity:.55}
    </style></head><body><div class="glow"></div><h1>${title}</h1><p>${sub}</p><div class="bar"></div>
    <div class="phone"><img src="data:image/png;base64,${img}"></div></body></html>`)
    await page.waitForTimeout(400)
    await page.screenshot({ path: `${OUT}${out}` })
    console.log(out)
    await page.close()
  }
  // GIF recorriendo las pantallas (ffmpeg; si no está, se omite sin romper nada).
  try {
    const frames = PRODUCT.slice(0, 5).map(([, out]) => `${OUT}${out}`)
    const run = promisify(execFile)
    const inputs = frames.flatMap((f) => ['-loop', '1', '-t', '1.4', '-i', f])
    const filter = frames.map((_, i) => `[${i}:v]scale=540:675,fps=12[v${i}]`).join(';') +
      `;${frames.map((_, i) => `[v${i}]`).join('')}concat=n=${frames.length}:v=1:a=0,split[a][b];[a]palettegen[p];[b][p]paletteuse`
    await run('ffmpeg', ['-y', ...inputs, '-filter_complex', filter, `${OUT}producto.gif`])
    console.log('producto.gif')
  } catch { console.log('sin ffmpeg: GIF omitido') }
}

async function main() {
  await mkdir(OUT, { recursive: true })
  const vite = spawn('node', ['node_modules/vite/bin/vite.js', '--port', String(PORT), '--strictPort'], {
    env: { ...process.env, VITE_SUPABASE_URL: 'https://demo.invalid', VITE_SUPABASE_ANON_KEY: 'demo' },
    stdio: 'ignore',
  })
  try {
    for (let i = 0; i < 60; i++) {
      try { if ((await fetch(`http://localhost:${PORT}/`)).ok) break } catch { /* aún no */ }
      await new Promise((r) => setTimeout(r, 500))
    }
    const browser = await chromium.launch()
    const shots = [
      ['/', 'hoy.png', 'light'],
      ['/', 'hoy-oscuro.png', 'dark'],
      ['/plan', 'plan.png', 'light'],
      ['/compra', 'compra.png', 'light', 'nextWeek'],
      ['/stock', 'stock.png', 'light'],
      ['/mas/progreso', 'progreso.png', 'light', 'scrollChart'],
    ]
    for (const [path, file, scheme, action] of shots) {
      const page = await browser.newPage({ viewport: { width: 390, height: 844 }, colorScheme: scheme, reducedMotion: 'reduce' })
      const user = { id: ALEX, aud: 'authenticated', role: 'authenticated', email: 'alex@demo.test' }
      const session = {
        access_token: 'demo', refresh_token: 'demo', token_type: 'bearer',
        expires_at: Math.floor(Date.now() / 1000) + 86400, expires_in: 86400, user,
      }
      await page.addInitScript((s) => localStorage.setItem('sb-demo-auth-token', JSON.stringify(s)), session)
      await page.route('**://demo.invalid/**', async (route) => {
        const url = new URL(route.request().url())
        const table = url.pathname.split('/').pop()
        const body = url.pathname.includes('/auth/v1/user') ? user : (TABLES[table]?.(url) ?? [])
        await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) })
      })
      await page.goto(`http://localhost:${PORT}${path}`, { waitUntil: 'networkidle' })
      await page.waitForTimeout(3500)
      // La compra de la semana en curso casi vacía un domingo no vende nada:
      // se captura la semana siguiente, con la lista completa.
      if (action === 'nextWeek') {
        await page.getByRole('button', { name: 'Semana siguiente' }).click()
        await page.waitForTimeout(2500)
      }
      if (action === 'scrollChart') {
        // Que se vea la gráfica de tendencia, no solo la tarjeta de arriba.
        await page.evaluate(() => window.scrollTo(0, 620))
        await page.waitForTimeout(600)
      } else {
        await page.evaluate(() => window.scrollTo(0, 0))
      }
      await page.waitForTimeout(300)
      await page.screenshot({ path: `${OUT}${file}` })
      console.log(file, (await page.locator('body').innerText()).slice(0, 80).replace(/\n/g, ' · '))
      await page.close()
    }
    await composeProduct(browser)
    await browser.close()
  } finally {
    vite.kill()
  }
}

await main()
