// Capturas del README con datos ficticios, sin tocar producción ni necesitar Supabase local.
//
// Cómo: levanta Vite con una URL de Supabase falsa e intercepta sus peticiones en el navegador
// (Playwright `route`), respondiendo con filas inventadas de una casa de ejemplo (Alex y Sam).
// La app real renderiza sus pantallas con esos datos; no hay datos reales en ninguna captura.
//
// Uso:  node scripts/capturas-readme.mjs   (requiere `npm ci` y el Chromium de Playwright:
//        con --solo-producto recompone las imágenes desde las capturas crudas existentes)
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
// Hero en collage (abanico de pantallas), una imagen editada distinta por
// funcionalidad y una pieza animada en bucle (las pantallas se abren en abanico
// con perspectiva). Se componen en el navegador desde las capturas crudas,
// con la tipografía y los colores de la marca. Sin datos reales.
const DARK = '#0F1411', GREEN = '#7CC79C', DEEP = '#2F6B4F', CREAM = '#F3F5EF'
async function composeProduct(browser) {
  const { mkdtemp, writeFile, rm } = await import('node:fs/promises')
  const { tmpdir } = await import('node:os')
  const b64 = async (p) => (await readFile(p)).toString('base64')
  const shot = {}
  for (const n of ['hoy', 'hoy-oscuro', 'plan', 'compra', 'stock', 'progreso'])
    shot[n] = `data:image/png;base64,${await b64(`${OUT}${n}.png`)}`
  const font = await b64(new URL('../node_modules/@fontsource-variable/figtree/files/figtree-latin-wght-normal.woff2', import.meta.url).pathname)
  const icon = `data:image/svg+xml;base64,${await b64(new URL('../assets/brand/taper-icono.svg', import.meta.url).pathname)}`

  const CSS = `
    @font-face{font-family:Figtree;src:url(data:font/woff2;base64,${font}) format('woff2');font-weight:300 900}
    *{margin:0;box-sizing:border-box;font-family:Figtree,system-ui,sans-serif}
    body{overflow:hidden;position:relative}
    .phone{position:absolute;border-radius:46px;border:11px solid #1b231e;overflow:hidden;background:#fff;
      box-shadow:0 46px 90px rgba(0,0,0,.42),0 10px 26px rgba(0,0,0,.28)}
    .phone img{display:block;width:100%}
    .phone::after{content:'';position:absolute;inset:0;background:linear-gradient(115deg,rgba(255,255,255,.20) 0%,rgba(255,255,255,0) 34%)}
    .kicker{font-size:25px;font-weight:800;letter-spacing:7px;text-transform:uppercase}
    h1{font-weight:850;letter-spacing:-2.5px;line-height:1.0}
    h2{font-size:66px;font-weight:850;letter-spacing:-2px;line-height:1.04}
    .sub{font-size:30px;line-height:1.42;font-weight:500}
    .chip{display:inline-block;padding:13px 24px;border-radius:999px;font-size:24px;font-weight:700}
    .card{position:absolute;border-radius:26px;box-shadow:0 30px 60px rgba(0,0,0,.30)}
    .dots{background-image:radial-gradient(rgba(124,199,156,.34) 3px,transparent 3.5px);background-size:34px 34px}
    .dots-dark{background-image:radial-gradient(rgba(47,107,79,.28) 3px,transparent 3.5px);background-size:34px 34px}
    .zoom{position:absolute;overflow:hidden;border-radius:26px;box-shadow:0 34px 70px rgba(0,0,0,.34)}
    .zoom img{position:absolute;left:0}
  `
  const page$ = async (w, h, body, bg) => {
    const page = await browser.newPage({ viewport: { width: w, height: h } })
    await page.setContent(`<!doctype html><html><head><meta charset="utf-8"><style>${CSS}
      body{width:${w}px;height:${h}px;background:${bg}}</style></head><body>${body}</body></html>`)
    await page.waitForTimeout(350)
    return page
  }
  const save = async (out, w, h, body, bg) => {
    const page = await page$(w, h, body, bg)
    await page.screenshot({ path: `${OUT}${out}` })
    console.log(out)
    await page.close()
  }
  const phone = (name, style) => `<div class="phone" style="${style}"><img src="${shot[name]}"></div>`
  const steam = (color, style) => `<svg style="position:absolute;${style}" width="340" height="300" viewBox="0 0 340 300" fill="none">
    ${[70, 170, 270].map((x) => `<path d="M${x} 285 C ${x - 55} 215, ${x + 55} 160, ${x} 90 C ${x - 40} 40, ${x + 25} 25, ${x} 5" stroke="${color}" stroke-width="17" stroke-linecap="round" opacity=".5"/>`).join('')}</svg>`

  // Hero: collage en abanico, todas las pantallas juntas en una pieza.
  const fan = [
    ['stock', -330, -13, 0], ['plan', -172, -6.5, 1], ['hoy', 0, 0, 3],
    ['compra', 172, 6.5, 2], ['progreso', 330, 13, 0],
  ].map(([n, x, r, z]) => phone(n,
    `width:${n === 'hoy' ? 336 : 300}px;left:calc(1155px + ${x}px);bottom:${n === 'hoy' ? -150 : -215}px;
     transform:translateX(-50%) rotate(${r}deg);z-index:${z}`)).join('')
  await save('hero.png', 1600, 1000, `
    <div class="dots" style="position:absolute;inset:0;opacity:.5;mask-image:radial-gradient(720px 560px at 76% 42%,#000 30%,transparent 75%)"></div>
    <div style="position:absolute;width:980px;height:980px;border-radius:50%;background:${GREEN};opacity:.15;filter:blur(150px);top:-420px;right:-220px"></div>
    <div style="position:absolute;width:620px;height:620px;border-radius:50%;background:${DEEP};opacity:.5;filter:blur(140px);bottom:-360px;left:-180px"></div>
    ${steam(GREEN, 'top:30px;right:56px;opacity:.32;transform:scale(.72);transform-origin:top right')}
    <div style="position:absolute;left:92px;top:96px;width:660px;color:${CREAM};z-index:5">
      <div style="display:flex;align-items:center;gap:22px">
        <img src="${icon}" style="width:88px;height:88px;border-radius:24px">
        <div style="font-size:44px;font-weight:850;letter-spacing:10px">TÁPER</div>
      </div>
      <h1 style="font-size:88px;margin-top:64px">La dieta, la compra<br>y la despensa.<br><span style="color:${GREEN}">En orden.</span></h1>
      <p class="sub" style="margin-top:34px;opacity:.78;width:505px">Qué toca comer hoy, cuánto le toca a cada persona, qué hay en casa y qué falta comprar. Sin hacer cuentas.</p>
      <div style="margin-top:40px;display:flex;gap:12px;flex-wrap:nowrap">
        ${['Plan semanal', 'Macros por persona', 'Compra automática'].map((c) =>
          `<span class="chip" style="font-size:21px;padding:11px 19px;white-space:nowrap;background:#1a2a20;color:${GREEN};border:1.5px solid rgba(124,199,156,.45)">${c}</span>`).join('')}
      </div>
    </div>${fan}`,
    `radial-gradient(1100px 760px at 78% 30%,#1d2b21 0%,${DARK} 62%)`)

  // Hoy y macros: zoom sobre la tarjeta de kcal con anotación.
  await save('seccion-hoy.png', 1600, 900, `
    <div class="dots-dark" style="position:absolute;inset:0;opacity:.55;mask-image:radial-gradient(640px 520px at 88% 20%,#000 20%,transparent 72%)"></div>
    <div style="position:absolute;width:760px;height:760px;border:3px solid rgba(47,107,79,.25);border-radius:50%;right:-260px;top:-300px"></div>
    <div style="position:absolute;width:520px;height:520px;border:3px solid rgba(47,107,79,.18);border-radius:50%;right:-140px;top:-180px"></div>
    <div style="position:absolute;left:92px;top:118px;width:640px;color:${DARK}">
      <div class="kicker" style="color:${DEEP}">Hoy</div>
      <h2 style="margin-top:26px">Qué toca comer hoy, y cuánto le toca a cada uno</h2>
      <p class="sub" style="margin-top:28px;opacity:.72">Las cantidades de cada plato se calculan para que cada persona llegue a sus kcal y sus macros. Tú solo confirmas lo comido.</p>
      <div style="margin-top:38px;display:flex;gap:14px">
        <span class="chip" style="background:${DEEP};color:${CREAM}">Kcal y macros por persona</span>
        <span class="chip" style="background:#e2ead9;color:${DEEP}">Comida a comida</span>
      </div>
    </div>
    ${phone('hoy', 'width:402px;right:118px;top:64px;transform:rotate(3deg)')}
    <div class="zoom" style="width:612px;height:188px;left:500px;bottom:56px;transform:rotate(-2deg);border:3px solid #fff">
      <img src="${shot.hoy}" style="width:640px;top:-274px;left:-14px">
    </div>
    <div class="chip" style="position:absolute;left:856px;bottom:222px;background:${DARK};color:${GREEN};transform:rotate(-2deg);box-shadow:0 18px 36px rgba(0,0,0,.3)">1.340 de 2.369 kcal · P 81 · H 178 · G 28</div>`,
    `linear-gradient(120deg,${CREAM} 55%,#e6eee0 100%)`)

  // Plan: fondo verde oscuro con la semana de fondo y tarjetas de opciones.
  await save('seccion-plan.png', 1600, 900, `
    <div style="position:absolute;inset:0;display:flex">${'LUN MAR MIÉ JUE VIE SÁB DOM'.split(' ').map((d) =>
      `<div style="flex:1;border-left:1.5px solid rgba(124,199,156,.14);padding:34px 0 0 26px;font-size:24px;font-weight:800;letter-spacing:5px;color:rgba(124,199,156,.4)">${d}</div>`).join('')}</div>
    <div style="position:absolute;width:820px;height:820px;border-radius:50%;background:${GREEN};opacity:.13;filter:blur(150px);bottom:-460px;right:-160px"></div>
    ${phone('plan', 'width:392px;left:104px;top:78px;transform:rotate(-3deg)')}
    <div style="position:absolute;left:620px;top:104px;width:860px;color:${CREAM}">
      <div class="kicker" style="color:${GREEN}">Plan semanal</div>
      <h2 style="margin-top:26px">La semana, repartida<br>sin discusiones</h2>
      <p class="sub" style="margin-top:26px;opacity:.76;width:760px">Se importa la dieta y la app reparte las comidas por la semana, con opciones por comida. Cada uno puede elegir la suya.</p>
    </div>
    ${[['Avena con plátano', 'hay en casa', 640, 520, -1.5], ['Tostadas con huevo', '28 g de proteína', 830, 636, 1.5], ['Distinta para cada uno', 'sin cocinar dos veces', 1060, 520, -1]]
      .map(([t, s, x, y, r]) => `<div class="card" style="left:${x}px;top:${y}px;transform:rotate(${r}deg);background:${CREAM};color:${DARK};padding:26px 34px">
        <div style="font-size:31px;font-weight:800">${t}</div><div style="font-size:24px;color:${DEEP};font-weight:700;margin-top:4px">${s}</div></div>`).join('')}`,
    `linear-gradient(140deg,#16211a 0%,${DARK} 70%)`)

  // Compra: la ecuación plan menos stock, con ticket flotante.
  await save('seccion-compra.png', 1600, 900, `
    <div class="dots-dark" style="position:absolute;inset:0;opacity:.5;mask-image:radial-gradient(700px 540px at 12% 88%,#000 15%,transparent 72%)"></div>
    <div style="position:absolute;left:92px;top:100px;width:820px;color:${DARK}">
      <div class="kicker" style="color:${DEEP}">Compra</div>
      <h2 style="margin-top:26px">La lista de la compra<br>sale sola</h2>
      <div style="margin-top:42px;display:flex;align-items:center;gap:13px;flex-wrap:nowrap">
        <span class="chip" style="font-size:22px;padding:11px 20px;white-space:nowrap;background:#fff;color:${DARK};border:2px solid #d5ddcb">Plan de la semana</span>
        <span style="font-size:38px;font-weight:850;color:${DEEP}">−</span>
        <span class="chip" style="font-size:22px;padding:11px 20px;white-space:nowrap;background:#fff;color:${DARK};border:2px solid #d5ddcb">Lo que ya hay en casa</span>
        <span style="font-size:38px;font-weight:850;color:${DEEP}">=</span>
        <span class="chip" style="font-size:22px;padding:11px 20px;white-space:nowrap;background:${DEEP};color:${CREAM}">Lista por tienda</span>
      </div>
      <p class="sub" style="margin-top:34px;opacity:.72;width:660px">Cantidades calculadas, agrupada por tienda. Al guardarla, el stock se actualiza solo.</p>
    </div>
    <div class="card" style="left:120px;bottom:44px;width:470px;background:#fff;color:${DARK};padding:30px 36px;transform:rotate(-2deg)">
      <div style="font-size:24px;font-weight:800;letter-spacing:4px;color:${DEEP}">MERCADONA · 13 PRODUCTOS</div>
      ${[['Copos de avena', '150 g', true], ['Huevo', '720 g', true], ['Leche semidesnatada', '1,6 kg', false], ['Lentejas', '1,3 kg', false]]
        .map(([n, q, done]) => `<div style="display:flex;justify-content:space-between;align-items:center;margin-top:20px;font-size:27px;${done ? 'opacity:.45;text-decoration:line-through' : 'font-weight:650'}">
          <span>${done ? '☑' : '☐'}&nbsp; ${n}</span><b>${q}</b></div>`).join('')}
    </div>
    ${phone('compra', 'width:402px;right:110px;top:58px;transform:rotate(2.5deg)')}`,
    `linear-gradient(115deg,#e9f0e2 0%,${CREAM} 58%)`)

  // Stock: buscador en grande y las tres ubicaciones.
  await save('seccion-stock.png', 1600, 900, `
    ${[0, 1, 2].map((i) => `<div style="position:absolute;width:${300 + i * 170}px;height:${300 + i * 170}px;border:3px solid rgba(124,199,156,${0.32 - i * 0.09});border-radius:52px;transform:rotate(${18 + i * 9}deg);left:${-120 - i * 60}px;bottom:${-190 - i * 55}px"></div>`).join('')}
    <div style="position:absolute;width:760px;height:760px;border-radius:50%;background:${GREEN};opacity:.12;filter:blur(150px);top:-420px;left:300px"></div>
    <div style="position:absolute;left:92px;top:104px;width:760px;color:${CREAM}">
      <div class="kicker" style="color:${GREEN}">Despensa</div>
      <h2 style="margin-top:26px">¿Tengo…?<br>Respondido en un vistazo</h2>
      <p class="sub" style="margin-top:26px;opacity:.76;width:680px">Stock por ubicación, envases abiertos y paquetes de carnicería etiquetados por comida, con aviso para descongelar a tiempo.</p>
    </div>
    <div style="position:absolute;left:92px;bottom:84px;display:flex;gap:18px">
      ${[['Despensa', 'arroz, lentejas, avena'], ['Nevera', 'huevos, yogur, pollo'], ['Congelador', 'salmón · descongelar hoy']]
        .map(([t, s], i) => `<div class="card" style="position:relative;background:${i === 2 ? GREEN : 'rgba(243,245,239,.08)'};color:${i === 2 ? DARK : CREAM};
          border:1.5px solid rgba(124,199,156,.4);padding:24px 30px;transform:rotate(${[-1.5, 1, -1][i]}deg)">
          <div style="font-size:30px;font-weight:850">${t}</div><div style="font-size:22px;opacity:.75;margin-top:4px">${s}</div></div>`).join('')}
    </div>
    ${phone('stock', 'width:402px;right:110px;top:58px;transform:rotate(-2.5deg)')}`,
    `radial-gradient(1000px 700px at 30% 0%,#1c2a20 0%,${DARK} 64%)`)

  // Progreso: gráfica ampliada con la tendencia anotada.
  await save('seccion-progreso.png', 1600, 900, `
    <div class="dots-dark" style="position:absolute;inset:0;opacity:.5;mask-image:radial-gradient(680px 520px at 90% 12%,#000 15%,transparent 72%)"></div>
    <div style="position:absolute;left:92px;top:96px;width:820px;color:${DARK}">
      <div class="kicker" style="color:${DEEP}">Progreso</div>
      <h2 style="margin-top:26px">La tendencia, no el peso<br>de un día suelto</h2>
      <p class="sub" style="margin-top:26px;opacity:.72;width:720px">Peso, medidas y fotos de revisión por persona, con el ritmo real y la próxima revisión a la vista.</p>
    </div>
    <div class="zoom" style="width:772px;height:424px;left:92px;bottom:52px;border:3px solid #fff;transform:rotate(-1deg)">
      <img src="${shot.progreso}" style="width:772px;top:-286px">
    </div>
    <div class="chip" style="position:absolute;left:120px;bottom:448px;background:${DEEP};color:${CREAM};transform:rotate(-1deg);box-shadow:0 18px 36px rgba(0,0,0,.28)">−0,5 kg/sem · al ritmo del objetivo</div>
    ${phone('progreso', 'width:392px;right:104px;top:70px;transform:rotate(3deg)')}`,
    `linear-gradient(125deg,${CREAM} 52%,#e4ecdb 100%)`)

  // Avisos: notificaciones flotantes sobre la pantalla oscura.
  await save('seccion-avisos.png', 1600, 900, `
    <div style="position:absolute;width:840px;height:840px;border-radius:50%;background:${GREEN};opacity:.12;filter:blur(150px);top:-460px;right:60px"></div>
    ${steam(GREEN, 'bottom:20px;right:70px;opacity:.4;transform:scale(.8)')}
    ${phone('hoy-oscuro', 'width:392px;left:104px;top:74px;transform:rotate(-3deg)')}
    <div style="position:absolute;left:620px;top:92px;width:880px;color:${CREAM}">
      <div class="kicker" style="color:${GREEN}">Avisos</div>
      <h2 style="margin-top:26px">Te avisa antes de que<br>sea un problema</h2>
    </div>
    ${[['Descongela el salmón', 'Es para la cena de mañana', 660, 330, -1.5],
       ['Mañana falta yogur', 'Ya está en la lista de la compra', 760, 478, 1.2],
       ['Batido de las 18:00', 'Toca ahora', 660, 626, -1]]
      .map(([t, s, x, y, r]) => `<div class="card" style="left:${x}px;top:${y}px;width:640px;background:rgba(243,245,239,.97);color:${DARK};padding:26px 34px;transform:rotate(${r}deg)">
        <div style="display:flex;gap:18px;align-items:flex-start">
          <img src="${icon}" style="width:44px;height:44px;border-radius:13px">
          <div><div style="font-size:31px;font-weight:850">${t}</div>
          <div style="font-size:25px;opacity:.68;margin-top:3px">${s}</div></div>
        </div></div>`).join('')}`,
    `linear-gradient(145deg,#141d17 0%,${DARK} 68%)`)

  // MCP: conversación con el asistente, sin captura de pantalla.
  await save('seccion-mcp.png', 1600, 900, `
    <div style="position:absolute;width:900px;height:900px;border:3px solid rgba(47,107,79,.22);border-radius:50%;left:-420px;bottom:-520px"></div>
    <div style="position:absolute;width:620px;height:620px;border:3px solid rgba(47,107,79,.16);border-radius:50%;left:-280px;bottom:-380px"></div>
    <div class="dots-dark" style="position:absolute;inset:0;opacity:.45;mask-image:radial-gradient(620px 500px at 6% 8%,#000 15%,transparent 70%)"></div>
    <div style="position:absolute;left:92px;top:150px;width:600px;color:${DARK}">
      <div class="kicker" style="color:${DEEP}">Asistente</div>
      <h2 style="margin-top:26px">Pregúntale<br>a tu asistente</h2>
      <p class="sub" style="margin-top:28px;opacity:.72">Táper habla MCP: tu asistente de IA consulta el plan, el stock y la compra, y registra comidas cuando se lo pides.</p>
      <div style="margin-top:36px;display:flex;gap:14px">
        ${['Plan', 'Stock', 'Compra'].map((c) => `<span class="chip" style="background:#e2ead9;color:${DEEP}">${c}</span>`).join('')}
      </div>
    </div>
    <div class="card" style="right:96px;top:96px;width:740px;background:#fff;padding:44px;transform:rotate(1.2deg)">
      <div style="margin-left:auto;width:fit-content;max-width:88%;background:${DEEP};color:${CREAM};border-radius:26px 26px 8px 26px;padding:22px 30px;font-size:29px;font-weight:600">¿Qué toca cenar hoy? ¿Hay salmón en casa?</div>
      <div style="margin-top:26px;width:fit-content;max-width:92%;background:#eef2e8;color:${DARK};border-radius:26px 26px 26px 8px;padding:22px 30px;font-size:29px;line-height:1.4">
        Salmón a la plancha con patatas. Hay <b>180 g en el congelador</b>: sácalo esta noche y mañana no te falta nada.</div>
      <div style="margin:26px 0 0 auto;width:fit-content;max-width:88%;background:${DEEP};color:${CREAM};border-radius:26px 26px 8px 26px;padding:22px 30px;font-size:29px;font-weight:600">Apunta que el almuerzo lo comí fuera</div>
      <div style="margin-top:26px;width:fit-content;background:#eef2e8;color:${DARK};border-radius:26px 26px 26px 8px;padding:22px 30px;font-size:29px">Hecho, con los macros estimados. ✓</div>
    </div>`,
    `linear-gradient(120deg,#e7efe0 0%,${CREAM} 55%)`)

  // Pieza animada: las pantallas se abren en abanico con perspectiva, en bucle.
  // Se renderiza fotograma a fotograma (sin pase de diapositivas) y se monta
  // con ffmpeg; si no está, se omite sin romper nada.
  try {
    const W = 800, H = 500, FRAMES = 56
    const names = ['stock', 'plan', 'hoy', 'compra', 'progreso']
    const page = await page$(W, H, `
      <div class="dots" style="position:absolute;inset:0;opacity:.45;mask-image:radial-gradient(560px 420px at 50% 46%,#000 25%,transparent 78%)"></div>
      <div style="position:absolute;width:640px;height:640px;border-radius:50%;background:${GREEN};opacity:.16;filter:blur(110px);top:-300px;right:-120px"></div>
      <div style="position:absolute;left:36px;top:30px;display:flex;align-items:center;gap:14px;color:${CREAM};z-index:9">
        <img src="${icon}" style="width:44px;height:44px;border-radius:13px">
        <div style="font-size:23px;font-weight:850;letter-spacing:6px">TÁPER</div>
      </div>
      <div id="escena" style="position:absolute;inset:0;perspective:1250px">
        ${names.map((n, i) => `<div class="phone" id="p${i}" style="width:164px;left:50%;top:52%;border-width:8px;border-radius:34px"><img src="${shot[n]}"></div>`).join('')}
      </div>
      <div id="titular" style="position:absolute;left:0;right:0;bottom:32px;text-align:center;color:${CREAM};
        font-size:33px;font-weight:850;letter-spacing:-1px;z-index:9">La dieta, la compra y la despensa. <span style="color:${GREEN}">En orden.</span></div>`,
      `radial-gradient(760px 540px at 50% 34%,#1d2b21 0%,${DARK} 66%)`)
    const dir = await mkdtemp(`${tmpdir()}/taper-anim-`)
    for (let f = 0; f < FRAMES; f++) {
      await page.evaluate((t) => {
        const ease = (x) => 1 - Math.pow(1 - x, 3)
        const fan = t < 0.34 ? ease(t / 0.34) : t < 0.72 ? 1 : 1 - ease((t - 0.72) / 0.28)
        for (let i = 0; i < 5; i++) {
          const k = i - 2
          const bob = Math.sin(t * Math.PI * 2 + i * 0.9) * 5 * fan
          const el = document.getElementById(`p${i}`)
          el.style.transform = `translate(-50%,-50%) translate(${k * 110 * fan}px,${Math.abs(k) * 14 * fan + bob}px)
            rotate(${k * 7.5 * fan}deg) rotateY(${-k * 13 * fan}deg) scale(${k === 0 ? 1.1 : 1 - Math.abs(k) * 0.045})`
          el.style.zIndex = 5 - Math.abs(k)
          el.style.boxShadow = `0 ${30 + 26 * fan}px ${60 + 40 * fan}px rgba(0,0,0,.48)`
        }
        const tit = document.getElementById('titular')
        tit.style.opacity = fan
        tit.style.transform = `translateY(${(1 - fan) * 26}px)`
      }, f / FRAMES)
      await writeFile(`${dir}/f${String(f).padStart(3, '0')}.png`, await page.screenshot())
    }
    await page.close()
    const run = promisify(execFile)
    await run('ffmpeg', ['-y', '-framerate', '14', '-i', `${dir}/f%03d.png`,
      '-c:v', 'libwebp_anim', '-quality', '72', '-loop', '0', `${OUT}hero-animado.webp`])
    await rm(dir, { recursive: true, force: true })
    console.log('hero-animado.webp')
  } catch (e) { console.log('animación omitida:', e.message) }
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

if (process.argv.includes('--solo-producto')) {
  const browser = await chromium.launch()
  await composeProduct(browser)
  await browser.close()
} else {
  await main()
}
