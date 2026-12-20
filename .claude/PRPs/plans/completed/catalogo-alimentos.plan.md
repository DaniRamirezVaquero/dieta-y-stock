# Plan: Catálogo de alimentos (alimentos, unidades caseras y biblioteca de platos)

## Summary
Tercera fase del PRD: dar a cada hogar un catálogo propio de alimentos (macros por 100 g, categoría proteína/hidrato/otro, tienda y ubicación habituales, básico de despensa, máximo por ración), sus **unidades caseras → gramos** («1 tostada = 30 g», «1 lata = 52 g») y una **biblioteca de platos** con ingredientes principal/periférico/básico y cantidades por ración o por tanda. Un catálogo inicial con los 191 alimentos y 5 platos de la dieta real se carga con un botón (RPC idempotente, datos en migración para que existan también en producción). Pantallas en «Más → Alimentos» y «Más → Platos»: los dos miembros de la casa consultan y editan (el catálogo es un dato compartido; regla de permisos corregida en el PRD el 01-11-2026).

## User Story
Como miembro de la casa (usuario 1 o su pareja), quiero tener los alimentos de mi dieta con sus macros, su tienda y sus unidades caseras, y los platos con su receta completa, para que la app pueda pasar de macros a gramos (fase 5), de la dieta a la lista de la compra (fase 7) y reutilizar las recetas entre dietas (fase 4).

## Problem → Solution
No existe ningún dato de alimentos ni de platos; «Más» solo gestiona la casa → tablas `foods`, `food_units`, `dishes`, `dish_ingredients` con RLS por hogar, RPC de guardado atómico, catálogo inicial cargable en un toque y pantallas de lista y edición en móvil.

## Metadata
- **Complexity**: Large
- **Source PRD**: `.claude/PRPs/prds/gestion-dieta-y-stock.prd.md`
- **PRD Phase**: 3 — Catálogo de alimentos (en paralelo con la fase 2)
- **Estimated Files**: ~30 (≈ 24 nuevos, 6 modificados)

---

## UX Design

### Before
```
┌─────────────────────────────┐
│ Más                         │
│ ┌─ Casa del usuario 1 ────────┐ │
│ │ ● usuario 1 (tú) Administra│ │
│ │ ● Pareja      Consulta  │ │
│ │ Código · Cambiar nombre │ │
│ └─────────────────────────┘ │
│ Sesión  [Cerrar sesión]     │
└─────────────────────────────┘
```

### After
```
Más                                   Alimentos                       Editar alimento
┌──────────────────────────┐  ┌──────────────────────────────┐  ┌──────────────────────────────┐
│ Casa del usuario 1 (igual)   │  │ ‹ Más                         │  │ ‹ Alimentos                   │
│                          │  │ Alimentos              [＋]   │  │ Pechuga de pollo              │
│ Cocina                   │  │ [Buscar alimento…         ]   │  │ Nombre [Pechuga de pollo    ] │
│ ┌──────────────────────┐ │  │ [Todos|Proteína|Hidrato|Otro] │  │ Tipo [Proteína|Hidrato|Otro]  │
│ │ 🥕 Alimentos   80  › │ │  │ ┌──────────────────────────┐ │  │ Por 100 g                     │
│ │ 🍲 Platos       5  › │ │  │ │ Pechuga de pollo         │ │  │ [kcal 110][P 23,1]            │
│ └──────────────────────┘ │  │ │ 110 kcal · P 23 H 0 G 2  │ │  │ [H 0     ][G 1,9 ]            │
│ (iconos Lucide, no emoji)│  │ │            [Carnicería]  │ │  │ ⚠ Las kcal no cuadran… (aviso)│
│ Sesión ...               │  │ └──────────────────────────┘ │  │ Tienda [Frut|Carn|Merc|Otra]  │
└──────────────────────────┘  │ ...                          │  │ Dónde  [Despensa|Nevera|Cong] │
                              └──────────────────────────────┘  │ ☐ Básico de despensa          │
Alimentos vacío                                                 │ Máximo por ración [200] g     │
┌──────────────────────────────┐                                │ Unidades caseras              │
│ Aún no tienes alimentos      │                                │ [tostada ][30] g  [Quitar]    │
│ Carga los de tu dieta y      │                                │ [Añadir unidad]               │
│ ajústalos después.           │                                │ [Guardar]  [Borrar alimento]  │
│ [Cargar alimentos y platos]  │                                └──────────────────────────────┘
└──────────────────────────────┘

Platos                         Editar plato
┌──────────────────────────────┐  ┌──────────────────────────────┐
│ Platos                 [＋]  │  │ Nombre [Lentejas con verd…]  │
│ ┌──────────────────────────┐ │  │ ☑ Apto para tanda            │
│ │ Lentejas con verduras y  │ │  │ Días en nevera [3]           │
│ │ pollo        [Tanda]     │ │  │ Ingredientes                 │
│ │ Pollo · Lentejas · 4 más │ │  │ ┌ panel (surface-tint) ────┐ │
│ └──────────────────────────┘ │  │ │ Alimento [Pechuga pollo▾]│ │
└──────────────────────────────┘  │ │ Papel [Proteína princ.▾] │ │
                                  │ │            [Quitar]      │ │
                                  │ ├──────────────────────────┤ │
                                  │ │ Alimento [Zanahoria   ▾] │ │
                                  │ │ Papel [Periférico     ▾] │ │
                                  │ │ Cantidad [1] [ud ▾]      │ │
                                  │ │ [Por ración|Por tanda]   │ │
                                  │ │ ☐ Cuenta en las kcal     │ │
                                  │ └──────────────────────────┘ │
                                  │ [Añadir ingrediente]         │
                                  │ [Guardar] [Borrar plato]     │
                                  └──────────────────────────────┘
```

### Interaction Changes
| Touchpoint | Before | After | Notes |
|---|---|---|---|
| Más | Solo casa y sesión | Sección «Cocina» con enlaces a Alimentos y Platos (filas de 48 px con icono Lucide y chevron) | Visible para los dos roles |
| `/mas/alimentos` | No existe | Lista con búsqueda (sin acentos), filtro por tipo, macros tabulares y tienda | Igual para los dos miembros (filas enlazadas y botón ＋) |
| Catálogo vacío | — | «Cargar alimentos y platos» (RPC idempotente), para cualquier miembro | Tras cargar, la lista se refresca |
| `/mas/alimentos/nuevo` y `/:foodId` | — | Formulario de alimento + unidades caseras; aviso (no bloqueo) si kcal ≠ 4P+4H+9G ±20 % | Cualquier miembro (sin `RequireAdmin`) |
| `/mas/platos` | — | Lista con badge «Tanda» y resumen de principales | Igual para los dos miembros |
| `/mas/platos/nuevo` y `/:dishId` | — | Formulario de plato con editor de ingredientes | Cualquier miembro |
| Borrar alimento usado en un plato | — | Mensaje «Lo usa algún plato. Quítalo del plato antes de borrarlo.» | FK 23503 |

---

## Mandatory Reading

| Priority | File | Lines | Why |
|---|---|---|---|
| P0 | `DESIGN.md` | 144-305 | Tokens, recipientes, segmentado, campos, checks, zonas táctiles 44/48 px, reglas |
| P0 | `PRODUCT.md` | all | Voz (tuteo breve, botones que nombran la acción), roles |
| P0 | `CLAUDE.md` | all | Plantilla RLS, comandos, shadcn, happy-dom, puertos 563xx |
| P0 | `supabase/migrations/20261031201226_households.sql` | all | Plantilla de RLS, funciones `private.*`, RPC, grants |
| P0 | `supabase/tests/households_rls.test.sql` | all | Estructura pgTAP, `pg_temp.login`, `set_config('test.*')` |
| P0 | `src/lib/household.ts` | all | Capa de datos: `Result<T>`, `failure()`, mapeo snake→camel, validación a mano, mensajes |
| P0 | `src/lib/household.test.ts` | 1-30 | Mock de `supabase` con `queryChain` |
| P0 | `src/pages/MorePage.tsx` + `MorePage.test.tsx` | all | Carga con `useEffect` + `ignore`, errores `role="alert"`, mocks de `useAuth` |
| P1 | `src/lib/authErrors.ts` | all | Mapa de errores conocidos → mensajes en español |
| P1 | `src/components/Field.tsx`, `Segmented.tsx`, `PageHeader.tsx`, `ui/card.tsx`, `ui/badge.tsx`, `ui/button.tsx` | all | Componentes base a reutilizar |
| P1 | `src/auth/guards.tsx` | 63-71 | `RequireAdmin` existe, pero el catálogo NO lo usa (solo ajustes globales de la casa) |
| P1 | `src/routes/router.tsx`, `paths.ts` | all | Dónde colgar las rutas nuevas |
| P1 | `e2e/auth.spec.ts` | 1-40 | `signUp` y alta de casa en E2E |
| P2 | `.claude/PRPs/prds/gestion-dieta-y-stock.prd.md` | 44-61, 131-146, 200-203 | Decisiones resueltas (equivalencias, umbral, tanda, básicos) |
| P2 | `src/index.css` | 170-215 | Utilidades `text-display/title/section/body/label/quantity` |

## External Documentation

| Topic | Source | Key Takeaway |
|---|---|---|
| Upsert con índice de expresión | PostgreSQL `INSERT … ON CONFLICT` | `on conflict (household_id, lower(name)) do nothing` infiere el índice único de expresión si coincide exactamente |
| FK compuestas y `NO ACTION` | PostgreSQL docs, Constraints | `NO ACTION` se comprueba al final de la sentencia (las cascadas desde `households` no fallan); `RESTRICT` se comprueba al instante y sí rompería el borrado en cascada |
| FK compuesta con columna nula | PostgreSQL `MATCH SIMPLE` (por defecto) | Si `unit_id` es null no se comprueba la FK `(food_id, unit_id)` → «gramos» sin unidad |
| Embedding PostgREST | supabase-js `select('…, food_units(id, name, grams)')` | Con una sola FK entre dos tablas el embedding es directo; si hay ambigüedad, `tabla!nombre_constraint(...)` |
| `numeric` en supabase-js | PostgREST | Devuelve número JSON; los tipos generados lo tipan `number` |
| Datos nutricionales | BEDCA (bedca.net) y etiquetas de Mercadona | Valores por 100 g en crudo/tal como se compra; se copian a la tabla del hogar y son editables |

No hace falta más investigación: la fase usa patrones internos ya establecidos (RLS por hogar, RPC, `Result<T>`, páginas con `useEffect`).

---

## Patterns to Mirror

### NAMING_CONVENTION
```ts
// SOURCE: src/lib/household.ts:5-19
export type Membership = { householdId: string; householdName: string; role: HouseholdRole; displayName: string }
type Result<T> = { data: T; error: null } | { data: null; error: { message: string } }
const HOUSEHOLD_NAME_MAX = 60
```
- Archivos de librería en camelCase (`household.ts`), componentes y páginas en PascalCase (`MorePage.tsx`). Constantes en `UPPER_SNAKE`. Tipos de dominio en camelCase; columnas SQL en snake_case. Textos de UI en español; identificadores y valores de enum en inglés.

### ERROR_HANDLING
```ts
// SOURCE: src/lib/household.ts:21-31, 140-157
const failure = (message: string): { data: null; error: { message: string } } => ({ data: null, error: { message } })

function validName(value: string, max: number, what: string): Result<string> {
  const name = value.trim()
  if (name.length === 0) return failure(`Escribe ${what}.`)
  if (name.length > max) return failure(`${what[0].toUpperCase()}${what.slice(1)} admite hasta ${max} caracteres.`)
  return { data: name, error: null }
}
...
  if (error) return failure('No se ha podido guardar el nombre. Inténtalo de nuevo.')
  // RLS no lanza error cuando no eres admin: simplemente no actualiza ninguna fila.
  if (data.length === 0) return failure('Solo quien administra la casa puede cambiar esto.')
```
```ts
// SOURCE: src/lib/authErrors.ts:6-24 — mapa de claves conocidas (código o texto de la excepción) → mensaje
const KNOWN_ERRORS: ReadonlyArray<readonly [string, string]> = [ ['invalid_code', 'Ese código no existe. …'], ... ]
export function authErrorMessage(error: ErrorLike): string { ... }
```
- La capa de datos nunca lanza: devuelve `Result<T>`. Las páginas muestran `error.message` en `<p role="alert" className="text-body text-destructive">`.

### LOGGING_PATTERN
- No hay logging en cliente (sin `console.*`, lo prohíbe la regla de revisión). Los errores se convierten en mensajes de UI. En SQL, `raise exception '<clave>'` con claves cortas en snake_case (`not_member`, `not_found`) que la capa TS traduce.

### REPOSITORY_PATTERN
```ts
// SOURCE: src/lib/household.ts:62-85
export async function fetchMembers(householdId: string): Promise<Result<Member[]>> {
  const { data, error } = await supabase
    .from('household_members')
    .select('user_id, role, display_name, color')
    .eq('household_id', householdId)
    .order('joined_at')
  if (error) return failure(error.message)
  return { data: data.map((row) => ({ userId: row.user_id, ... })), error: null }
}
export async function createHousehold(...): Promise<Result<string>> {
  ...
  const { data, error } = await supabase.rpc('create_household', { household_name: house.data, member_name: member.data })
  return error ? failure(error.message) : { data, error: null }
}
```

### SQL / RLS PATTERN
```sql
-- SOURCE: supabase/migrations/20261031201226_households.sql:32-49, 57-64, 148-167
create function private.is_household_admin(hid uuid) returns boolean
language sql stable security definer set search_path = '' as $$ ... $$;
create policy "Miembros ven su hogar" on public.households
  for select to authenticated using ((select private.is_household_member(id)));
create policy "Admin edita su hogar" on public.households
  for update to authenticated
  using ((select private.is_household_admin(id))) with check ((select private.is_household_admin(id)));
revoke all on public.households from anon, authenticated;
grant select (...) on public.households to authenticated;
revoke execute on function public.create_household(text, text) from public, anon;
grant execute on function public.create_household(text, text) to authenticated;
```

### SERVICE_PATTERN (página con carga)
```tsx
// SOURCE: src/pages/MorePage.tsx:112-131
useEffect(() => {
  let ignore = false
  fetchMembers(membership.householdId).then(({ data }) => {
    if (ignore) return
    setMembersFailed(data === null)
    if (data) setMembers(data)
  })
  return () => { ignore = true }
}, [membership.householdId, isAdmin])
```
```tsx
// SOURCE: src/pages/MorePage.tsx:184-193 — acceso a auth en páginas
const auth = useAuth()
if (auth.status !== 'signedIn' || !auth.membership) return null
```

### TEST_STRUCTURE
```ts
// SOURCE: src/lib/household.test.ts:1-26
const { from, rpc } = vi.hoisted(() => ({ from: vi.fn(), rpc: vi.fn() }))
vi.mock('@/lib/supabase', () => ({ supabase: { from, rpc } }))
function queryChain(result: unknown) {
  const chain: Record<string, unknown> = {}
  for (const method of ['select', 'eq', 'order', 'update', 'maybeSingle']) chain[method] = vi.fn(() => chain)
  chain.then = (resolve: (value: unknown) => unknown) => Promise.resolve(result).then(resolve)
  return chain
}
```
```ts
// SOURCE: src/pages/MorePage.test.tsx:6-40 — página: mocks hoisted de useAuth y de la lib, render, findBy*
vi.mock('@/lib/supabase', () => ({ supabase: {} }))
vi.mock('@/auth/useAuth', () => ({ useAuth: mocks.useAuth }))
vi.mock('@/lib/household', async (importOriginal) => ({ ...(await importOriginal<typeof import('@/lib/household')>()), fetchMembers: mocks.fetchMembers }))
```
```sql
-- SOURCE: supabase/tests/households_rls.test.sql:1-20
begin;
create extension if not exists pgtap with schema extensions;
select plan(14);
insert into auth.users (id, email) values ('1111…', 'admin@test.local'), ...;
create function pg_temp.login(uid uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true),
         set_config('role', 'authenticated', true);
$$;
...
select * from finish();
rollback;
```
- Páginas que usan `Link`/`useNavigate` se renderizan dentro de `createMemoryRouter` + `RouterProvider` (ver `src/layouts/AppLayout.test.tsx` / `src/auth/guards.test.tsx` para el patrón exacto antes de escribir los tests de páginas).

---

## Files to Change

| File | Action | Justification |
|---|---|---|
| `supabase/migrations/20261101120000_catalog.sql` | CREATE | Enums, tablas `foods`, `food_units`, `dishes`, `dish_ingredients`, RLS, grants, RPC `save_food`, `save_dish` |
| `supabase/migrations/20261101120100_starter_catalog.sql` | CREATE | RPC `load_starter_catalog(hid)` con los 191 alimentos y 5 platos de la dieta real |
| `supabase/tests/catalog_rls.test.sql` | CREATE | Aislamiento por hogar, viewer SÍ escribe en su casa, intruso no, constraints, FK compuestas, RPC |
| `supabase/tests/starter_catalog.test.sql` | CREATE | Carga: cualquier miembro (intruso no), idempotente, cuenta, lentejas con periféricos |
| `supabase/seed.sql` | UPDATE | Comentario: el catálogo se carga por RPC (está en migración para que exista en producción) |
| `src/types/database.ts` | UPDATE (regenerado) | `npm run db:types` |
| `src/lib/result.ts` | CREATE | `Result<T>` y `failure()` compartidos |
| `src/lib/household.ts` | UPDATE | Importar `Result`/`failure` de `result.ts` (sin cambio de comportamiento) |
| `src/lib/nutrition.ts` + `.test.ts` | CREATE | `parseDecimal`, `formatNumber`, `kcalFromMacros`, `kcalMismatch`, `gramsOf` |
| `src/lib/text.ts` + `.test.ts` | CREATE | `normalizeSearch`, `matchesQuery` (sin acentos ni mayúsculas) |
| `src/lib/catalogLabels.ts` | CREATE | Etiquetas en español de los enums |
| `src/lib/catalogErrors.ts` + `.test.ts` | CREATE | Errores SQL → mensajes |
| `src/lib/foods.ts` + `.test.ts` | CREATE | `fetchFoods`, `saveFood`, `deleteFood`, `loadStarterCatalog`, `validateFoodDraft` |
| `src/lib/dishes.ts` + `.test.ts` | CREATE | `fetchDishes`, `fetchDish`, `saveDish`, `deleteDish`, `validateDishDraft`, `summarizeDish` |
| `src/components/NativeSelect.tsx` + `.test.tsx` | CREATE | `<select>` nativo con etiqueta y estilo de campo |
| `src/components/CheckboxRow.tsx` + `.test.tsx` | CREATE | Casilla de 22 px en fila de 48 px |
| `src/components/BackLink.tsx` | CREATE | «‹ Más» / «‹ Alimentos» en subpáginas |
| `src/components/LinkRow.tsx` | CREATE | Fila de navegación 48 px (icono, texto, cifra, chevron) para «Cocina» |
| `src/pages/catalog/FoodsPage.tsx` + `.test.tsx` | CREATE | Lista, búsqueda, filtro, estado vacío con carga inicial |
| `src/pages/catalog/FoodFormPage.tsx` + `.test.tsx` | CREATE | Alta/edición/borrado de alimento |
| `src/pages/catalog/UnitsEditor.tsx` | CREATE | Lista editable de unidades caseras |
| `src/pages/catalog/DishesPage.tsx` + `.test.tsx` | CREATE | Lista de platos |
| `src/pages/catalog/DishFormPage.tsx` + `.test.tsx` | CREATE | Alta/edición/borrado de plato |
| `src/pages/catalog/IngredientEditor.tsx` | CREATE | Panel de un ingrediente |
| `src/routes/paths.ts` | UPDATE | Rutas nuevas y `foodPath(id)`, `dishPath(id)` |
| `src/routes/router.tsx` | UPDATE | Rutas de catálogo (sin `RequireAdmin`) |
| `src/pages/MorePage.tsx` + `.test.tsx` | UPDATE | Sección «Cocina» |
| `e2e/helpers.ts` | CREATE | `signUp`, `createHousehold` reutilizables |
| `e2e/auth.spec.ts` | UPDATE | Usar `helpers.ts` |
| `e2e/catalog.spec.ts` | CREATE | Cargar catálogo, ver lentejas, crear alimento |
| `CLAUDE.md` | UPDATE | Nota: datos de referencia en migraciones, no en `seed.sql` |

## NOT Building

- Búsqueda en línea en BEDCA u Open Food Facts desde la app (los datos iniciales se escriben en la migración; ampliar con búsqueda queda para cuando la pida la fase 4).
- Diccionario de líneas del ticket («PECHUGA 2 UND ≈ 450 g»): es de la fase 8.
- Cálculo de gramos por persona, comodín del batido y límites de escalado: fase 5 (aquí solo se guarda `max_serving_g`).
- Dietas, opciones y alternativas (fase 4); stock, envases y lista de la compra (fase 7). Aquí solo se define el enum `storage_location` y la tienda por defecto.
- Fibra, azúcares, sal u otros micronutrientes.
- Fotos de alimentos, códigos de barras, marcas múltiples por alimento.
- Recetas con pasos de cocina (PRD: fuera de alcance).
- Duplicar platos, importar/exportar catálogo, historial de cambios.

---

## Data Model (decisiones)

- **Pesos en crudo / tal como se compra** (legumbres, arroz y quinoa en seco; carne y pescado en crudo; fruta pelada). Es la unidad en la que se compra y se descuenta del stock; el motor de la fase 5 calcula sobre lo mismo. Se explica en el formulario: «Valores por 100 g en crudo».
- **Categoría** `food_category`: `protein` · `carb` · `other` (Proteína / Hidrato / Otro). Decide qué alimentos se ofrecen como principal en el plato (aviso, no bloqueo).
- **Tienda** `store_kind`: `greengrocer` · `butcher` · `mercadona` · `other` (Frutería / Carnicería / Mercadona / Otra).
- **Ubicación** `storage_location`: `pantry` · `fridge` · `freezer` (Despensa / Nevera / Congelador). La reutiliza la fase 7.
- **Papel del ingrediente** `ingredient_role`: `main_protein` · `main_carb` · `peripheral` · `staple`. Como mucho una proteína principal y un hidrato principal por plato (índices únicos parciales).
- **Base de la cantidad** `quantity_basis`: `serving` · `batch` (por ración / por tanda), solo en periféricos.
- **Cantidad** = `amount` + `unit_id` opcional (null = gramos). Gramos efectivos = `amount × unit.grams`. Los principales no llevan cantidad (los escala la fase 5); los periféricos la exigen; los básicos la admiten opcional (AOVE 10 g, que cuenta en kcal).
- **Integridad entre hogares con FK compuestas**: `foods` tiene `unique (household_id, id)` y las tablas hijas referencian `(household_id, food_id)`; `food_units` tiene `unique (food_id, id)` y `dish_ingredients` referencia `(food_id, unit_id)` → una unidad siempre es del mismo alimento y nada cruza de hogar. Todas con la acción por defecto **NO ACTION** (no `RESTRICT`).
- **Catálogo inicial por RPC, no por `seed.sql`**: `seed.sql` solo corre en local con `db reset`; en producción no existiría. `load_starter_catalog(hid)` es `security definer`, comprueba que quien llama es miembro de la casa y es idempotente (`on conflict … do nothing`).

---

## Step-by-Step Tasks

### Task 1: Migración del catálogo (esquema + RLS + RPC de guardado)
- **ACTION**: crear `supabase/migrations/20261101120000_catalog.sql` (si la fase 2 ya ha mergeado una migración con timestamp posterior, usar uno mayor que el último existente).
- **IMPLEMENT**:
  ```sql
  -- Fase 3: catálogo de alimentos, unidades caseras y biblioteca de platos.
  create type public.food_category as enum ('protein', 'carb', 'other');
  create type public.store_kind as enum ('greengrocer', 'butcher', 'mercadona', 'other');
  create type public.storage_location as enum ('pantry', 'fridge', 'freezer');
  create type public.ingredient_role as enum ('main_protein', 'main_carb', 'peripheral', 'staple');
  create type public.quantity_basis as enum ('serving', 'batch');

  create table public.foods (
    id uuid primary key default gen_random_uuid(),
    household_id uuid not null references public.households (id) on delete cascade,
    name text not null check (char_length(name) between 1 and 80),
    category public.food_category not null,
    kcal_100g numeric(5,1) not null check (kcal_100g between 0 and 900),
    protein_100g numeric(4,1) not null check (protein_100g between 0 and 100),
    carbs_100g numeric(4,1) not null check (carbs_100g between 0 and 100),
    fat_100g numeric(4,1) not null check (fat_100g between 0 and 100),
    default_store public.store_kind not null,
    default_location public.storage_location not null,
    is_pantry_staple boolean not null default false,
    max_serving_g numeric(5,1) check (max_serving_g > 0 and max_serving_g <= 2000),
    created_at timestamptz not null default now(),
    constraint foods_macros_le_100 check (protein_100g + carbs_100g + fat_100g <= 100),
    constraint foods_household_id_key unique (household_id, id)
  );
  create unique index foods_household_name_key on public.foods (household_id, lower(name));
  -- (household_id, lower(name)) ya cubre las búsquedas por household_id.

  create table public.food_units (
    id uuid primary key default gen_random_uuid(),
    household_id uuid not null references public.households (id) on delete cascade,
    food_id uuid not null,
    name text not null check (char_length(name) between 1 and 30),
    grams numeric(6,1) not null check (grams > 0 and grams <= 5000),
    constraint food_units_food_fkey foreign key (household_id, food_id)
      references public.foods (household_id, id) on delete cascade,
    constraint food_units_food_id_key unique (food_id, id)
  );
  create unique index food_units_food_name_key on public.food_units (food_id, lower(name));
  create index food_units_household_id_idx on public.food_units (household_id);

  create table public.dishes (
    id uuid primary key default gen_random_uuid(),
    household_id uuid not null references public.households (id) on delete cascade,
    name text not null check (char_length(name) between 1 and 80),
    batch_friendly boolean not null default false,
    fridge_days smallint not null default 3 check (fridge_days between 1 and 14),
    created_at timestamptz not null default now(),
    constraint dishes_household_id_key unique (household_id, id)
  );
  create unique index dishes_household_name_key on public.dishes (household_id, lower(name));

  create table public.dish_ingredients (
    id uuid primary key default gen_random_uuid(),
    household_id uuid not null references public.households (id) on delete cascade,
    dish_id uuid not null,
    food_id uuid not null,
    role public.ingredient_role not null,
    amount numeric(6,2),
    unit_id uuid,
    basis public.quantity_basis,
    counts_kcal boolean not null default false,
    position smallint not null default 0,
    constraint dish_ingredients_dish_fkey foreign key (household_id, dish_id)
      references public.dishes (household_id, id) on delete cascade,
    -- NO ACTION (por defecto), no RESTRICT: se comprueba al final de la sentencia y deja
    -- borrar el hogar en cascada; borrar un alimento usado da 23503.
    constraint dish_ingredients_food_fkey foreign key (household_id, food_id)
      references public.foods (household_id, id),
    constraint dish_ingredients_unit_fkey foreign key (food_id, unit_id)
      references public.food_units (food_id, id),
    constraint dish_ingredients_dish_food_key unique (dish_id, food_id),
    constraint dish_ingredients_amount_by_role check (
      (role in ('main_protein', 'main_carb') and amount is null and unit_id is null and basis is null)
      or (role = 'peripheral' and amount > 0 and basis is not null)
      or (role = 'staple' and basis is null and (amount is null or amount > 0))
    )
  );
  create unique index dish_ingredients_one_main_protein on public.dish_ingredients (dish_id) where role = 'main_protein';
  create unique index dish_ingredients_one_main_carb on public.dish_ingredients (dish_id) where role = 'main_carb';
  create index dish_ingredients_household_id_idx on public.dish_ingredients (household_id);
  create index dish_ingredients_food_idx on public.dish_ingredients (household_id, food_id);
  create index dish_ingredients_unit_idx on public.dish_ingredients (food_id, unit_id);
  ```
  - RLS: `enable row level security` en las cuatro; por tabla cuatro políticas según la plantilla de `CLAUDE.md` (`"Miembros ven …"` SELECT con `(select private.is_household_member(household_id))`; `"Miembros crean/editan/borran …"` INSERT `with check`, UPDATE `using`+`with check`, DELETE `using` con `(select private.is_household_member(household_id))`), todas `to authenticated`. **Regla de permisos (PRD corregido el 01-11-2026)**: el catálogo es un dato compartido de la casa, así que lo edita cualquier miembro; `is_household_admin` queda solo para ajustes globales (nombre, invitación, miembros). La plantilla de `CLAUDE.md` de esta rama aún dice admin: la fase 2 la actualiza y gana al fusionar; no tocarla aquí.
  - Grants: `revoke all on <tabla> from anon, authenticated; grant select, insert, update, delete on <tabla> to authenticated;` (las RPC son `security invoker` y necesitan los privilegios; RLS limita a los miembros de la casa).
  - RPC `public.save_food(hid uuid, food jsonb, units jsonb) returns uuid`, `language plpgsql security invoker set search_path = ''`:
    1. `if not (select private.is_household_member(hid)) then raise exception 'not_member'; end if;`
    2. Si `food->>'id'` es null → `insert into public.foods (household_id, name, category, kcal_100g, …) values (hid, trim(food->>'name'), (food->>'category')::public.food_category, (food->>'kcal_100g')::numeric, …, nullif(food->>'max_serving_g','')::numeric) returning id into fid;`. Si no → `update … where id = (food->>'id')::uuid and household_id = hid returning id into fid; if fid is null then raise exception 'not_found'; end if;`.
    3. Borrar unidades quitadas: `delete from public.food_units fu where fu.food_id = fid and not exists (select 1 from jsonb_array_elements(units) u where (u->>'id')::uuid = fu.id);`
    4. Upsert: `insert into public.food_units (id, household_id, food_id, name, grams) select coalesce((u->>'id')::uuid, gen_random_uuid()), hid, fid, trim(u->>'name'), (u->>'grams')::numeric from jsonb_array_elements(units) u on conflict (id) do update set name = excluded.name, grams = excluded.grams;`
    5. `return fid;`
  - RPC `public.save_dish(hid uuid, dish jsonb, ingredients jsonb) returns uuid`, igual estructura: check de miembro, insert/update de `dishes` (`name`, `batch_friendly`, `fridge_days`), `delete from public.dish_ingredients where dish_id = did;` y `insert … select … from jsonb_array_elements(ingredients) with ordinality as i(item, ord)` rellenando `position = ord - 1`, `amount = nullif(item->>'amount','')::numeric`, `unit_id = nullif(item->>'unit_id','')::uuid`, `basis = nullif(item->>'basis','')::public.quantity_basis`, `counts_kcal = coalesce((item->>'counts_kcal')::boolean, false)`.
  - Grants de funciones como en la fase 1: `revoke execute … from public, anon; grant execute … to authenticated;`.
- **MIRROR**: SQL / RLS PATTERN.
- **IMPORTS**: —
- **GOTCHA**:
  - `on conflict (id)` en `food_units` funciona con la PK; un `id` de otro hogar fallaría la FK compuesta `(household_id, food_id)`, así que no se puede secuestrar una unidad ajena.
  - Si se borra una unidad que usa un plato, `delete` da 23503 → la capa TS lo traduce.
  - Funciones `security invoker`: RLS se aplica dentro, pero el `is_household_member` explícito da un error claro en vez de «0 filas».
  - `set search_path = ''` obliga a calificar todo con `public.` (también los tipos enum en los casts).
- **VALIDATE**: `npm run db:reset` sin errores; `npx supabase db lint` sin avisos nuevos.

### Task 2: Migración del catálogo inicial
- **ACTION**: crear `supabase/migrations/20261101120100_starter_catalog.sql` con `public.load_starter_catalog(hid uuid) returns integer`.
- **IMPLEMENT**:
  - `language plpgsql security definer set search_path = ''`; primero `if not (select private.is_household_member(hid)) then raise exception 'not_member'; end if;`.
  - Alimentos: `insert into public.foods (household_id, name, category, kcal_100g, protein_100g, carbs_100g, fat_100g, default_store, default_location, is_pantry_staple, max_serving_g) select hid, v.* from (values …) as v(…) on conflict (household_id, lower(name)) do nothing;` → `get diagnostics inserted = row_count;`.
  - Unidades: `insert into public.food_units (household_id, food_id, name, grams) select hid, f.id, v.unit, v.grams from (values ('Pan de espelta','tostada',30), …) v(food, unit, grams) join public.foods f on f.household_id = hid and lower(f.name) = lower(v.food) on conflict (food_id, lower(name)) do nothing;`
  - Platos: insert `on conflict (household_id, lower(name)) do nothing`; ingredientes **solo para platos recién creados** (si el plato ya existía, no se tocan sus ingredientes): usar `returning id, name` en un CTE y unir con los VALUES de ingredientes por nombre de plato y de alimento (y de unidad, `left join` en `food_units`).
  - `return inserted;` (número de alimentos nuevos; 0 en la segunda llamada).
  - Grants: `revoke execute on function public.load_starter_catalog(uuid) from public, anon; grant execute … to authenticated;`.
  - **Datos de alimentos** (por 100 g en crudo; `cat`: P = protein, H = carb, O = other; tienda: F = greengrocer, C = butcher, M = mercadona, X = other; lugar: D = pantry, N = fridge, Z = freezer; `max` = `max_serving_g`; «básico» = `is_pantry_staple`):

    | Alimento | cat | kcal | P | H | G | tienda | lugar | max | básico | Unidades (nombre = g) |
    |---|---|---|---|---|---|---|---|---|---|---|
    | Pechuga de pollo | P | 110 | 23.1 | 0 | 1.9 | C | N | 200 | | |
    | Muslo de pollo sin piel | P | 120 | 19.5 | 0 | 4.6 | C | N | 250 | | ud = 110 |
    | Pechuga de pavo | P | 107 | 24 | 0 | 1 | C | N | 200 | | filete = 120 |
    | Fiambre de pavo 98 % | P | 98 | 20 | 1.5 | 1.2 | M | N | 150 | | loncha = 10 |
    | Jamón cocido extra | P | 105 | 20 | 1 | 2.5 | M | N | 150 | | loncha = 15 |
    | Jamón serrano | P | 241 | 31 | 0 | 13 | M | N | 80 | | loncha = 15 |
    | Carne picada de ternera | P | 180 | 19 | 0.5 | 11.5 | C | N | 200 | | hamburguesa = 120 |
    | Carne de kebab | P | 160 | 18 | 3 | 8.5 | M | N | 150 | | |
    | Atún al natural | P | 106 | 25 | 0 | 0.8 | M | D | 160 | | lata = 52 |
    | Salmón | P | 182 | 20 | 0 | 11.5 | M | N | 180 | | lomo = 125 |
    | Salmón ahumado | P | 150 | 22 | 0 | 6.6 | M | N | 120 | | sobre = 80 |
    | Merluza | P | 76 | 17 | 0 | 0.9 | M | Z | 250 | | |
    | Gambas peladas | P | 79 | 18 | 0 | 0.8 | M | Z | 200 | | |
    | Gambones | P | 86 | 19 | 0 | 1 | M | Z | 250 | | |
    | Sepia | P | 72 | 16 | 0.7 | 0.7 | M | Z | 250 | | |
    | Huevo | P | 141 | 12.7 | 0.7 | 9.7 | M | N | | | ud = 60 |
    | Queso fresco desnatado | P | 65 | 11 | 3.6 | 0.4 | M | N | 250 | | porción = 60 |
    | Queso fresco batido 0 % | P | 46 | 8 | 3.5 | 0.2 | M | N | 300 | | cucharada = 30 |
    | Queso cottage | P | 98 | 11 | 3.4 | 4.3 | M | N | 250 | | |
    | Yogur alto en proteínas | P | 62 | 10 | 4 | 0.4 | M | N | | | ud = 120 |
    | Proteína whey | P | 380 | 75 | 7 | 6 | X | D | | | cacito = 30 |
    | Filete de ternera | P | 133 | 21 | 0 | 5 | C | N | 200 | | filete = 150 |
    | Entrecot de ternera | P | 190 | 20 | 0 | 12 | C | N | 200 | | filete = 250 |
    | Solomillo de cerdo | P | 135 | 21 | 0 | 5.5 | C | N | 200 | | ud = 300 |
    | Cinta de lomo de cerdo | P | 152 | 21 | 0 | 7.5 | C | N | 200 | | filete = 120 |
    | Secreto ibérico | P | 270 | 17.5 | 0 | 22 | C | N | 150 | | |
    | Costillas de cerdo | P | 230 | 17 | 0 | 17.5 | C | N | 250 | | |
    | Alitas de pollo | P | 215 | 17.5 | 0 | 15.5 | C | N | 300 | | ud = 60 |
    | Hamburguesa de pollo | P | 123 | 16 | 1.6 | 5.8 | M | N | 200 | | ud = 100 |
    | Salchichas frescas | P | 250 | 13 | 1.5 | 22 | C | N | 150 | | ud = 60 |
    | Lomo embuchado | P | 199 | 38 | 0.5 | 5 | M | N | 60 | | loncha = 10 |
    | Dorada | P | 100 | 19 | 0 | 2.7 | M | N | 200 | | filete = 150 |
    | Rosada | P | 80 | 17 | 0 | 1.2 | M | Z | 250 | | filete = 150 |
    | Lenguado | P | 83 | 17.5 | 0 | 1.5 | M | Z | 200 | | filete = 100 |
    | Pez espada | P | 109 | 19.5 | 0 | 3.4 | M | Z | 200 | | rodaja = 150 |
    | Calamar | P | 75 | 15 | 1 | 1 | M | Z | 250 | | |
    | Pulpo | P | 70 | 14.5 | 1 | 1 | M | Z | 250 | | |
    | Sardina | P | 150 | 19 | 0 | 8 | M | N | 200 | | ud = 40 |
    | Boquerones en vinagre | P | 125 | 17 | 0.5 | 6 | M | N | 100 | | |
    | Melva en lata | P | 202 | 27 | 1 | 10 | M | D | 160 | | lata = 60 |
    | Caballa en lata | P | 202 | 24 | 0.5 | 11 | M | D | 160 | | lata = 65 |
    | Sardinas en lata | P | 190 | 21 | 0 | 12 | M | D | 120 | | lata = 70 |
    | Surimi | P | 95 | 8.5 | 12 | 1.5 | M | N | 150 | | palito = 15 |
    | Claras de huevo | P | 48 | 10.5 | 0.7 | 0.1 | M | N | | | clara = 33 |
    | Contramuslo de pollo | P | 140 | 18.5 | 0 | 7 | C | N | 250 | | ud = 150 |
    | Queso mozzarella | O | 240 | 18 | 1 | 18 | M | N | | | |
    | Queso havarti light | O | 270 | 27 | 0 | 17 | M | N | | | loncha = 20 |
    | Yogur natural | O | 61 | 3.5 | 4.7 | 3.3 | M | N | | | ud = 125 |
    | Yogur natural 0 % | O | 40 | 4.3 | 5.5 | 0.1 | M | N | | | ud = 125 |
    | Leche semidesnatada | O | 46 | 3.1 | 4.7 | 1.6 | M | D | | | vaso = 200 |
    | Leche desnatada | O | 35 | 3.4 | 4.9 | 0.1 | M | D | | | vaso = 200 |
    | Queso feta | O | 264 | 14 | 4 | 21 | M | N | | | porción = 30 |
    | Queso burrata | O | 245 | 12 | 1.5 | 21 | M | N | | | bola = 125 |
    | Queso de cabra | O | 270 | 19 | 1 | 21 | M | N | | | porción = 30 |
    | Queso light de untar | O | 120 | 10 | 5 | 6 | M | N | | | porción = 20 |
    | Queso rallado | O | 330 | 25 | 1 | 25 | M | N | | | puñado = 20 |
    | Kéfir | O | 74 | 3.9 | 5.1 | 4.2 | M | N | | | vaso = 200 |
    | Yogur griego natural | O | 125 | 5.5 | 4.5 | 9.5 | M | N | | | ud = 125 |
    | Gelatina proteica | O | 30 | 6 | 0.5 | 0 | M | N | | | ud = 100 |
    | Bebida de avena | O | 42 | 0.5 | 7.8 | 1.1 | M | D | | | vaso = 200 |
    | Bebida de almendras | O | 22 | 0.8 | 0.3 | 1.9 | M | D | | | vaso = 200 |
    | Leche de coco | O | 165 | 0.5 | 2.9 | 17 | M | D | | | lata = 400 |
    | Zumo de naranja | O | 43 | 0.7 | 9.5 | 0.2 | M | N | | | vaso = 200 |
    | Pan de espelta | H | 240 | 9.5 | 44 | 2 | M | D | | | tostada = 30 |
    | Pan de centeno | H | 241 | 8.5 | 45 | 1.7 | M | D | | | tostada = 30 |
    | Pan integral | H | 240 | 9 | 43 | 2.8 | M | D | | | mini bocadillo = 50 |
    | Biscote integral | H | 400 | 13 | 70 | 6.5 | M | D | | | ud = 9 |
    | Tostadas crujientes integrales | H | 400 | 13 | 69 | 6 | M | D | | | ud = 8 |
    | Tortilla de trigo integral | H | 300 | 9 | 48 | 7 | M | D | | | ud = 40 |
    | Lentejas | H | 310 | 24 | 49 | 1.8 | M | D | | | vasito = 70 |
    | Garbanzos | H | 355 | 19.3 | 55 | 6 | M | D | | | vasito = 70 |
    | Arroz | H | 354 | 6.7 | 79 | 0.6 | M | D | | | vasito = 70 |
    | Quinoa | H | 368 | 14 | 64 | 6 | M | D | | | vasito = 60 |
    | Patata | H | 77 | 2 | 17 | 0.1 | F | D | | | ud = 200 |
    | Copos de avena | H | 367 | 13.5 | 59 | 7 | M | D | | | cucharada = 10 |
    | Salvado de avena | H | 330 | 17 | 50 | 7 | M | D | | | cucharada = 10 |
    | Corn flakes | H | 378 | 7 | 84 | 0.9 | M | D | | | |
    | Guisantes | H | 81 | 5.4 | 14.5 | 0.4 | M | Z | | | |
    | Pan blanco | H | 265 | 9 | 52 | 1.5 | M | D | | | tostada = 30, pitufo = 70 |
    | Pan de semillas | H | 270 | 11 | 40 | 7 | M | D | | | tostada = 30 |
    | Pan de molde proteico | H | 250 | 18 | 27 | 7 | M | D | | | rebanada = 30 |
    | Pasta | H | 359 | 12.5 | 72 | 1.5 | M | D | | | ración = 80 |
    | Pasta integral | H | 335 | 13 | 63 | 2.5 | M | D | | | ración = 80 |
    | Noodles de arroz | H | 360 | 6 | 80 | 0.6 | M | D | | | nido = 50 |
    | Ñoquis | H | 150 | 3.5 | 32 | 0.5 | M | D | | | ración = 150 |
    | Arroz integral | H | 350 | 7.5 | 76 | 2.7 | M | D | | | vasito = 70 |
    | Boniato | H | 86 | 1.6 | 20 | 0.1 | F | D | | | ud = 250 |
    | Tortitas de arroz | H | 363 | 8.5 | 75 | 2.8 | M | D | | | ud = 9 |
    | Granola | H | 477 | 13.6 | 50 | 22.7 | M | D | | | cucharada = 15 |
    | Muesli | H | 370 | 9 | 64 | 7 | M | D | | | cucharada = 15 |
    | Edamame | H | 121 | 11 | 8 | 5 | M | Z | | | |
    | Espaguetis | H | 359 | 12.5 | 72 | 1.5 | M | D | | | ración = 80 |
    | Espaguetis integrales | H | 335 | 13 | 63 | 2.5 | M | D | | | ración = 80 |
    | Macarrones | H | 359 | 12.5 | 72 | 1.5 | M | D | | | ración = 80 |
    | Macarrones integrales | H | 335 | 13 | 63 | 2.5 | M | D | | | ración = 80 |
    | Tallarines | H | 365 | 13.5 | 70 | 3 | M | D | | | ración = 80 |
    | Fideos instantáneos | H | 440 | 9 | 60 | 18 | M | D | | | ud = 85 |
    | Arroz basmati | H | 351 | 8 | 78 | 0.8 | M | D | | | vasito = 70 |
    | Patatas baby | H | 77 | 2 | 17 | 0.1 | M | D | | | ud = 30 |
    | Higos | O | 74 | 0.8 | 16 | 0.3 | F | N | | | ud = 50 |
    | Uvas | O | 69 | 0.7 | 16 | 0.2 | F | N | | | racimo = 150 |
    | Granada | O | 83 | 1.7 | 16 | 1.2 | F | D | | | ud = 250 |
    | Manzana | O | 52 | 0.3 | 12 | 0.2 | F | D | | | ud = 180 |
    | Pera | O | 57 | 0.4 | 13 | 0.1 | F | D | | | ud = 180 |
    | Caqui | O | 70 | 0.6 | 16.5 | 0.2 | F | D | | | ud = 200 |
    | Melocotón | O | 39 | 0.9 | 8.5 | 0.3 | F | D | | | ud = 150 |
    | Frambuesas | O | 52 | 1.2 | 9 | 0.7 | F | N | | | |
    | Mandarina | O | 53 | 0.8 | 12 | 0.3 | F | D | | | ud = 80 |
    | Aguacate | O | 160 | 2 | 8.5 | 14.7 | F | D | | | ud = 150 |
    | Kiwi | O | 61 | 1.1 | 13 | 0.5 | F | D | | | ud = 75 |
    | Plátano | O | 89 | 1.1 | 20 | 0.3 | F | D | | | ud = 120 |
    | Ciruela | O | 46 | 0.7 | 10.5 | 0.3 | F | D | | | ud = 60 |
    | Castañas | O | 196 | 1.6 | 44 | 1.3 | F | D | | | ud = 10 |
    | Frutos rojos congelados | O | 45 | 1 | 9 | 0.3 | M | Z | | | |
    | Fresas congeladas | O | 33 | 0.7 | 7 | 0.3 | M | Z | | | |
    | Naranja | O | 47 | 0.9 | 11 | 0.2 | F | D | | | ud = 180 |
    | Pomelo | O | 32 | 0.6 | 7 | 0.1 | F | D | | | ud = 250 |
    | Chirimoya | O | 75 | 1.5 | 17.5 | 0.5 | F | D | | | ud = 300 |
    | Sandía | O | 30 | 0.6 | 7 | 0.2 | F | N | | | rodaja = 300 |
    | Melón | O | 34 | 0.8 | 8 | 0.2 | F | N | | | rodaja = 250 |
    | Piña | O | 50 | 0.5 | 12 | 0.1 | F | N | | | rodaja = 80 |
    | Nectarina | O | 44 | 1.1 | 9.5 | 0.3 | F | D | | | ud = 150 |
    | Fresas | O | 33 | 0.7 | 7.2 | 0.3 | F | N | | | tarrina = 250 |
    | Cerezas | O | 63 | 1 | 14.5 | 0.3 | F | N | | | ud = 8 |
    | Mango | O | 60 | 0.8 | 14 | 0.4 | F | D | | | ud = 300 |
    | Limón | O | 29 | 1.1 | 6 | 0.3 | F | D | | | ud = 100 |
    | Mix tropical congelado | O | 55 | 0.6 | 12.5 | 0.2 | M | Z | | | |
    | Bayas de goji | O | 345 | 14 | 64 | 0.4 | M | D | | | cucharada = 10 |
    | Pasas | O | 300 | 3 | 70 | 0.5 | M | D | | | puñado = 20 |
    | Dátiles | O | 285 | 2 | 68 | 0.2 | M | D | | | ud = 8 |
    | Persimón | O | 66 | 0.6 | 15.5 | 0.2 | F | D | | | ud = 200 |
    | Tomate | O | 18 | 0.9 | 3.5 | 0.2 | F | N | | | ud = 150 |
    | Tomate cherry | O | 20 | 0.9 | 3.9 | 0.2 | F | N | | | ud = 15 |
    | Lechuga | O | 15 | 1.4 | 2.2 | 0.2 | F | N | | | ud = 400 |
    | Canónigos | O | 21 | 2 | 2.5 | 0.4 | M | N | | | bolsa = 125 |
    | Zanahoria | O | 41 | 0.9 | 9 | 0.2 | F | N | | | ud = 80 |
    | Calabacín | O | 17 | 1.2 | 3 | 0.3 | F | N | | | ud = 250 |
    | Pimiento | O | 26 | 1 | 5 | 0.3 | F | N | | | ud = 150 |
    | Cebolla | O | 40 | 1.1 | 9 | 0.1 | F | D | | | ud = 150 |
    | Puerro | O | 31 | 1.5 | 6 | 0.3 | F | N | | | ud = 150 |
    | Apio | O | 16 | 0.7 | 3 | 0.2 | F | N | | | rama = 40 |
    | Espárragos trigueros | O | 20 | 2.2 | 2 | 0.1 | F | N | | | manojo = 250 |
    | Espinacas | O | 23 | 2.9 | 1.4 | 0.4 | M | N | | | bolsa = 300 |
    | Pepino | O | 15 | 0.7 | 3 | 0.1 | F | N | | | ud = 250 |
    | Remolacha cocida | O | 43 | 1.6 | 9 | 0.2 | M | N | | | |
    | Brócoli | O | 34 | 2.8 | 4 | 0.4 | F | N | | | ud = 400 |
    | Coliflor | O | 25 | 2 | 3 | 0.3 | F | N | | | ud = 600 |
    | Judías verdes | O | 28 | 1.8 | 4.5 | 0.2 | F | N | | | |
    | Champiñones | O | 21 | 3 | 1.5 | 0.3 | F | N | | | bandeja = 250 |
    | Berenjena | O | 24 | 1 | 4 | 0.2 | F | N | | | ud = 300 |
    | Col lombarda | O | 31 | 1.4 | 5.5 | 0.2 | F | N | | | ud = 800 |
    | Rúcula | O | 25 | 2.6 | 2 | 0.7 | M | N | | | bolsa = 80 |
    | Alcachofas | O | 35 | 2.8 | 5 | 0.2 | F | N | | | ud = 70 |
    | Calabaza | O | 26 | 1 | 5.5 | 0.1 | F | D | | | trozo = 300 |
    | Menestra de verduras congelada | O | 35 | 2.5 | 5 | 0.4 | M | Z | | | bolsa = 400 |
    | Maíz dulce | O | 83 | 3 | 15 | 1.2 | M | D | | | lata = 140 |
    | Cebolleta | O | 34 | 1.8 | 7 | 0.2 | F | N | | | ud = 50 |
    | Tomate frito | O | 74 | 1.5 | 9 | 3.5 | M | D | | | cucharada = 15 |
    | Nueces | O | 654 | 15 | 7 | 65 | M | D | | | ud = 5 |
    | Almendras | O | 579 | 21 | 9 | 50 | M | D | | | puñado = 25 |
    | Semillas de chía | O | 486 | 17 | 42 | 31 | M | D | | | cucharada = 10 |
    | Gelatina light | O | 6 | 1.5 | 0 | 0 | M | N | | | ud = 100 |
    | Salsa barbacoa cero | O | 40 | 0.5 | 8 | 0.2 | M | D | | | cucharada = 15 |
    | Aceite de oliva virgen extra | O | 899 | 0 | 0 | 99.9 | M | D | | sí | cucharada = 10 |
    | Ajo | O | 133 | 6.4 | 24 | 0.5 | F | D | | sí | diente = 5 |
    | Sal | O | 0 | 0 | 0 | 0 | M | D | | sí | |
    | Orégano | O | 265 | 9 | 42 | 4.3 | M | D | | sí | |
    | Canela | O | 247 | 4 | 55 | 1.2 | M | D | | sí | |
    | Café | O | 2 | 0.1 | 0.3 | 0 | M | D | | sí | |
    | Infusión | O | 1 | 0 | 0.2 | 0 | M | D | | sí | |
    | Crema de cacahuete | O | 600 | 25 | 14 | 50 | M | D | | | cucharada = 15 |
    | Pistachos | O | 562 | 20 | 28 | 45 | M | D | | | puñado = 25 |
    | Anacardos | O | 553 | 18 | 30 | 44 | M | D | | | puñado = 25 |
    | Semillas de lino | O | 534 | 18 | 29 | 42 | M | D | | | cucharada = 10 |
    | Sésamo | O | 573 | 18 | 23 | 50 | M | D | | | cucharada = 10 |
    | Chocolate negro 85 % | O | 560 | 10 | 20 | 45 | M | D | | | onza = 10 |
    | Paté | O | 330 | 10 | 3 | 30 | M | N | | | cucharada = 15 |
    | Salsa de soja | O | 60 | 8 | 5.5 | 0.1 | M | D | | | cucharada = 15 |
    | Pesto | O | 570 | 5.9 | 7.7 | 57 | M | N | | | cucharada = 15 |
    | Alioli | O | 712 | 1.1 | 1.5 | 78 | M | N | | | cucharada = 15 |
    | Gazpacho | O | 42 | 0.8 | 4.5 | 2.5 | M | N | | | vaso = 250 |
    | Salmorejo | O | 90 | 1.5 | 6 | 6.5 | M | N | | | vaso = 250 |
    | Aceitunas | O | 150 | 1 | 4 | 15 | M | D | | | ud = 4 |
    | Perejil | O | 40 | 3 | 6.3 | 0.8 | F | N | | sí | manojo = 30 |
    | Albahaca | O | 27 | 3.2 | 2.7 | 0.6 | F | N | | sí | manojo = 30 |
    | Hierbabuena | O | 44 | 3.3 | 8 | 0.7 | F | N | | sí | manojo = 30 |
    | Pimienta negra | O | 251 | 10.4 | 45 | 3.3 | M | D | | sí | |
    | Pimentón | O | 282 | 14 | 34 | 13 | M | D | | sí | |
    | Curry | O | 325 | 14 | 40 | 14 | M | D | | sí | |
    | Cúrcuma | O | 312 | 9.7 | 55 | 3.3 | M | D | | sí | |
    | Vinagre | O | 3 | 0 | 0.7 | 0 | M | D | | sí | |

    Nota: con estos números el alimento AOVE suma 99,9 g de macros (< 100 ✓). Chía, salvado y orégano incluyen la fibra en los hidratos para que `kcalMismatch` no avise.
  - **Platos** (`batch` = `batch_friendly`; ingredientes en orden; `peripheral` con `basis`; `kcal` = `counts_kcal`):
    1. **Lentejas con verduras y pollo** — tanda, 3 días: Pechuga de pollo `main_protein`; Lentejas `main_carb`; Zanahoria 1 ud por ración; Patata 100 g por ración, kcal; Cebolla 1 ud por tanda; Pimiento 1 ud por tanda; Aceite de oliva virgen extra 1 cucharada `staple`, kcal; Ajo 2 diente `staple`; Sal `staple`.
    2. **Crema de calabacín con pollo** — tanda, 3 días: Pechuga de pollo `main_protein`; Patata `main_carb`; Calabacín 150 g por ración; Cebolla 1 ud por tanda; Aceite de oliva virgen extra 1 cucharada `staple`, kcal; Sal `staple`.
    3. **Puchero con verduras, pollo y garbanzos** — tanda, 3 días: Muslo de pollo sin piel `main_protein`; Garbanzos `main_carb`; Zanahoria 1 ud por ración; Patata 100 g por ración, kcal; Puerro 1 ud por tanda; Apio 1 rama por tanda; Sal `staple`.
    4. **Faji-pizza integral** — sin tanda: Atún al natural `main_protein`; Tortilla de trigo integral `main_carb`; Tomate frito 2 cucharada por ración, kcal; Cebolla 30 g por ración; Queso mozzarella 30 g por ración, kcal; Orégano `staple`.
    5. **Salmón a la plancha con patatas cocidas** — sin tanda: Salmón `main_protein`; Patata `main_carb`; Aceite de oliva virgen extra 1 cucharada `staple`, kcal; Sal `staple`.
- **MIRROR**: SQL / RLS PATTERN (`security definer` + comprobación explícita, como `create_household`).
- **IMPORTS**: —
- **GOTCHA**:
  - Los VALUES con `numeric` mezclados con enteros necesitan cast en la primera fila (`110::numeric`) o en el `select` (`v.kcal::numeric`); los enums también (`'protein'::public.food_category`).
  - El `on conflict` con índice de expresión debe escribir la expresión igual que el índice: `(household_id, lower(name))`.
  - Ingredientes solo para platos nuevos: si usuario 1 editó un plato y vuelve a pulsar cargar, no se le pisa.
- **VALIDATE**: `npm run db:reset`; en `npx supabase db` psql: `select public.load_starter_catalog(<hid>)` como miembro devuelve 191 y 0 la segunda vez.

### Task 3: Tests pgTAP
- **ACTION**: crear `supabase/tests/catalog_rls.test.sql` y `supabase/tests/starter_catalog.test.sql`.
- **IMPLEMENT** (mismo esqueleto que `households_rls.test.sql`: usuarios A-admin, B-viewer de la casa A, C-admin de otra casa creada con `create_household`):
  - `catalog_rls`:
    1. admin A crea un alimento con `save_food` → `lives_ok`.
    2. admin A crea un plato con `save_dish` (proteína principal + periférico con unidad) → `lives_ok`.
    3. viewer B ve 1 alimento, sus unidades y el plato (`is(count…)`).
    4. viewer B SÍ escribe en su casa: `save_food` (alta y edición) → `lives_ok`; `update public.foods set name=… returning id` → `isnt_empty`; `save_dish` → `lives_ok`; borrar un alimento suyo sin usar → `isnt_empty`.
    5. admin C (intruso) no ve alimentos ni platos de A (`is_empty`); `save_food`/`save_dish`/`load_starter_catalog` con el `hid` de A → `throws_ok(…, 'P0001', 'not_member')`; `update`/`delete` sobre filas de A → `is_empty`; `insert into public.foods (household_id = A, …)` → `throws_ok(…, '42501')`.
    6. admin C: `save_dish` en su casa con `food_id` de A → `throws_ok(…, '23503')` (FK compuesta).
    7. `save_food` con `protein 60, carbs 50` → `throws_ok(…, '23514')`.
    8. plato con dos `main_protein` → `throws_ok(…, '23505')`.
    9. periférico sin `amount` → `throws_ok(…, '23514')`.
    10. unidad de otro alimento en un ingrediente → `throws_ok(…, '23503')`.
    11. borrar un alimento usado en un plato → `throws_ok(…, '23503')`.
    12. nombre repetido con otra capitalización → `throws_ok(…, '23505')`.
    13. `save_food` quitando una unidad no usada la borra (`is(count)`).
    14. borrar la casa en cascada (como `postgres`: `reset role`) no falla → `lives_ok` (demuestra NO ACTION).
  - `starter_catalog`: un miembro carga → `is(load_starter_catalog(hid), 191)`; segunda llamada → `0`; viewer de la casa → `lives_ok` (devuelve 0 si ya estaba cargado); intruso con hid ajeno → `throws_ok 'not_member'`; «Lentejas con verduras y pollo» tiene 1 `main_protein`, 1 `main_carb` y ≥ 3 `peripheral`; todos los alimentos tienen `default_store` (no nulo por esquema → comprobar recuento = 191); «Atún al natural» tiene unidad `lata` = 52.
- **MIRROR**: TEST_STRUCTURE (pgTAP).
- **GOTCHA**: `throws_ok` con código SQLSTATE y mensaje `null` cuando el mensaje es de Postgres; con mensaje exacto solo para `raise exception` propios. Usar `format(%L)` para meter ids desde `current_setting('test.*')`.
- **VALIDATE**: `npm run db:test` → todos los tests (incluidos los de la fase 1) en verde.

### Task 4: Tipos y utilidades puras
- **ACTION**: `npm run db:types`; crear `src/lib/result.ts`, `nutrition.ts`, `text.ts`, `catalogLabels.ts`, `catalogErrors.ts` con sus tests; refactor de `household.ts` para importar `Result`/`failure`.
- **IMPLEMENT**:
  ```ts
  // result.ts
  export type Result<T> = { data: T; error: null } | { data: null; error: { message: string } }
  export const failure = (message: string): { data: null; error: { message: string } } => ({ data: null, error: { message } })
  ```
  ```ts
  // nutrition.ts
  export type Macros = { kcal: number; protein: number; carbs: number; fat: number }
  const KCAL_PER_G = { protein: 4, carbs: 4, fat: 9 } as const
  const KCAL_TOLERANCE = 0.2
  const KCAL_MIN_CHECK = 20 // por debajo, la diferencia relativa no significa nada (verduras, café)
  export function parseDecimal(text: string): number | null // '12,5' → 12.5; '' → null; 'abc' → null; acepta espacios
  export function formatNumber(value: number, maxDecimals = 1): string // Intl es-ES: 23.1 → '23,1', 0 → '0'
  export function kcalFromMacros(m: Omit<Macros, 'kcal'>): number
  export function kcalMismatch(m: Macros): boolean // true si |kcal − calc| > 20 % de max(kcal, calc) y alguno ≥ 20
  export function gramsOf(amount: number, unitGrams: number | null): number // unitGrams null → gramos
  ```
  ```ts
  // text.ts
  export function normalizeSearch(text: string): string // NFD, quita diacríticos /\p{Diacritic}/gu, minúsculas, trim
  export function matchesQuery(name: string, query: string): boolean // query vacía → true; todas las palabras deben aparecer
  ```
  ```ts
  // catalogLabels.ts — tipos desde Database['public']['Enums']
  export const CATEGORY_LABEL: Record<FoodCategory, string> = { protein: 'Proteína', carb: 'Hidrato', other: 'Otro' }
  export const STORE_LABEL: Record<StoreKind, string> = { greengrocer: 'Frutería', butcher: 'Carnicería', mercadona: 'Mercadona', other: 'Otra' }
  export const LOCATION_LABEL: Record<StorageLocation, string> = { pantry: 'Despensa', fridge: 'Nevera', freezer: 'Congelador' }
  export const ROLE_LABEL: Record<IngredientRole, string> = { main_protein: 'Proteína principal', main_carb: 'Hidrato principal', peripheral: 'Periférico', staple: 'Básico de despensa' }
  export const BASIS_LABEL: Record<QuantityBasis, string> = { serving: 'Por ración', batch: 'Por tanda' }
  export const options = <T extends string>(labels: Record<T, string>) => (Object.keys(labels) as T[]).map((value) => ({ value, label: labels[value] }))
  ```
  ```ts
  // catalogErrors.ts — mismo esquema que authErrors.ts, busca por code y por message
  ['not_member', 'No perteneces a esta casa. Vuelve a entrar en la app.'],
  ['not_found', 'Ya no existe. Vuelve a la lista y recarga.'],
  ['foods_household_name_key', 'Ya tienes un alimento con ese nombre.'],
  ['dishes_household_name_key', 'Ya tienes un plato con ese nombre.'],
  ['food_units_food_name_key', 'Hay dos unidades con el mismo nombre.'],
  ['dish_ingredients_dish_food_key', 'Ese alimento está dos veces en el plato.'],
  ['dish_ingredients_one_main_protein', 'Solo puede haber una proteína principal.'],
  ['dish_ingredients_one_main_carb', 'Solo puede haber un hidrato principal.'],
  ['dish_ingredients_food_fkey', 'Lo usa algún plato. Quítalo del plato antes de borrarlo.'],
  ['dish_ingredients_unit_fkey', 'Esa unidad la usa algún plato. Cámbiala allí antes de quitarla.'],
  // genérico: 'No se ha podido guardar. Inténtalo de nuevo.'
  export function catalogErrorMessage(error: { message?: string; code?: string } | null): string
  ```
- **MIRROR**: NAMING_CONVENTION, ERROR_HANDLING (`authErrors.ts`).
- **IMPORTS**: `import type { Database } from '@/types/database'`.
- **GOTCHA**:
  - Los errores de PostgREST de violación de unicidad/FK traen el nombre del constraint en `message` («duplicate key value violates unique constraint "foods_household_name_key"») → por eso se nombran todos los constraints y los índices únicos. Comprobar el orden del mapa: las claves más específicas antes (`dish_ingredients_one_main_protein` contiene `main_protein`, no colisiona con otras).
  - El FK de borrar unidad (`dish_ingredients_unit_fkey`) aparece en el mensaje del `delete` de `food_units` dentro de `save_food`.
  - No usar `type="number"`: con locale es en Android la coma se pierde; se usa `inputMode="decimal"` + `parseDecimal`.
- **VALIDATE**: `npm test -- src/lib` verde; `npm run typecheck`.

### Task 5: Capa de datos `foods.ts`
- **ACTION**: crear `src/lib/foods.ts` + test.
- **IMPLEMENT**:
  ```ts
  export type FoodUnit = { id: string; name: string; grams: number }
  export type Food = { id: string; name: string; category: FoodCategory; kcal: number; protein: number; carbs: number; fat: number;
    store: StoreKind; location: StorageLocation; isStaple: boolean; maxServingG: number | null; units: FoodUnit[] }
  // Borrador del formulario: los números como texto tal cual se escriben.
  export type FoodDraft = { id?: string; name: string; category: FoodCategory; kcal: string; protein: string; carbs: string; fat: string;
    store: StoreKind; location: StorageLocation; isStaple: boolean; maxServingG: string; units: Array<{ id?: string; name: string; grams: string }> }
  const FOOD_NAME_MAX = 80
  const UNIT_NAME_MAX = 30
  const FOOD_COLUMNS = 'id, name, category, kcal_100g, protein_100g, carbs_100g, fat_100g, default_store, default_location, is_pantry_staple, max_serving_g, food_units(id, name, grams)'

  export async function fetchFoods(householdId: string): Promise<Result<Food[]>> // .from('foods').select(FOOD_COLUMNS).eq('household_id', hid).order('name'); unidades ordenadas por grams asc
  export function foodToDraft(food: Food): FoodDraft // formatNumber para los decimales (coma)
  export function emptyFoodDraft(): FoodDraft // category 'other', store 'mercadona', location 'pantry'
  export function validateFoodDraft(draft: FoodDraft): Result<SaveFoodInput>
  //   nombre: trim, 1..80 → 'Escribe el nombre del alimento.' / 'El nombre admite hasta 80 caracteres.'
  //   kcal 0..900, P/H/G 0..100 → 'Revisa las kcal: entre 0 y 900.' / 'Revisa la proteína: entre 0 y 100 g.' …
  //   P+H+G ≤ 100 → 'Proteína, hidratos y grasa no pueden pasar de 100 g.'
  //   maxServingG vacío → null; si no, > 0 y ≤ 2000
  //   unidades: ignorar filas totalmente vacías; nombre 1..30; gramos > 0; nombres únicos sin mayúsculas → 'Hay dos unidades con el mismo nombre.'
  export async function saveFood(householdId: string, input: SaveFoodInput): Promise<Result<string>>
  //   supabase.rpc('save_food', { hid, food: { id, name, category, kcal_100g, … }, units: [{ id?, name, grams }] }) → catalogErrorMessage
  export async function deleteFood(foodId: string): Promise<Result<null>>
  //   .from('foods').delete().eq('id', foodId).select('id'); data.length === 0 → 'Ya no existe. Vuelve a la lista y recarga.'
  export async function loadStarterCatalog(householdId: string): Promise<Result<number>> // rpc('load_starter_catalog', { hid })
  ```
- **MIRROR**: REPOSITORY_PATTERN, ERROR_HANDLING.
- **IMPORTS**: `supabase` de `@/lib/supabase`, `Result`/`failure` de `@/lib/result`, `catalogErrorMessage`, `formatNumber`/`parseDecimal` de `@/lib/nutrition`, tipos de enums de `@/types/database`.
- **GOTCHA**: `queryChain` del test necesita los métodos `delete` y `select` encadenados; añadir `'delete'` a la lista del helper (copiarlo en el test nuevo, no exportarlo). El objeto jsonb de la RPC se tipa como `Json`; construir objetos planos (sin `undefined`: omitir `id` si no hay).
- **VALIDATE**: test unitario de cada función (mapeo, validaciones con todos los mensajes, error de RPC mapeado, borrado sin filas), cobertura ≥ 80 %.

### Task 6: Capa de datos `dishes.ts`
- **ACTION**: crear `src/lib/dishes.ts` + test.
- **IMPLEMENT**:
  ```ts
  export type DishIngredient = { id: string; foodId: string; foodName: string; role: IngredientRole; amount: number | null;
    unitId: string | null; unitName: string | null; unitGrams: number | null; basis: QuantityBasis | null; countsKcal: boolean }
  export type Dish = { id: string; name: string; batchFriendly: boolean; fridgeDays: number; ingredients: DishIngredient[] }
  export type IngredientDraft = { key: string; foodId: string; role: IngredientRole; amount: string; unitId: string; basis: QuantityBasis; countsKcal: boolean }
  export type DishDraft = { id?: string; name: string; batchFriendly: boolean; fridgeDays: string; ingredients: IngredientDraft[] }
  const DISH_COLUMNS = 'id, name, batch_friendly, fridge_days, dish_ingredients(id, food_id, role, amount, unit_id, basis, counts_kcal, position, foods(name), food_units(name, grams))'

  export async function fetchDishes(householdId: string): Promise<Result<Dish[]>> // ingredientes ordenados por position
  export async function fetchDish(dishId: string): Promise<Result<Dish | null>> // .eq('id', id).maybeSingle()
  export function summarizeDish(dish: Dish): string // 'Pechuga de pollo · Lentejas · 4 más' (principales primero; sin principales: primeros 2)
  export function newIngredientDraft(): IngredientDraft // key = crypto.randomUUID(), role 'peripheral', basis 'serving', unitId '' (= gramos)
  export function validateDishDraft(draft: DishDraft): Result<SaveDishInput>
  //   nombre 1..80; fridgeDays entero 1..14 → 'Los días en nevera van de 1 a 14.'
  //   ≥ 1 ingrediente → 'Añade al menos un ingrediente.'; cada uno con foodId → 'Elige el alimento de cada ingrediente.'
  //   alimento repetido → 'Ese alimento está dos veces en el plato.'
  //   > 1 main_protein / main_carb → mensajes de catalogErrors
  //   periférico: amount > 0 obligatorio → 'Pon la cantidad de cada periférico.'
  //   principales: amount, unit y basis se envían null; básico: amount opcional, basis null
  export async function saveDish(householdId: string, input: SaveDishInput): Promise<Result<string>> // rpc('save_dish', …)
  export async function deleteDish(dishId: string): Promise<Result<null>>
  ```
- **MIRROR**: REPOSITORY_PATTERN.
- **IMPORTS**: igual que `foods.ts` + `type Food` para resolver unidades en el formulario.
- **GOTCHA**: el embedding `foods(name)` desde `dish_ingredients` usa la FK compuesta `dish_ingredients_food_fkey` y `food_units(...)` la `dish_ingredients_unit_fkey`; si PostgREST se queja de ambigüedad (PGRST201), usar `foods!dish_ingredients_food_fkey(name)` y `food_units!dish_ingredients_unit_fkey(name, grams)`. Probarlo contra la base local antes de cerrar la tarea (los tipos generados lo reflejan en `Relationships`).
- **VALIDATE**: tests de mapeo, resumen, todas las ramas de validación; prueba manual de `fetchDishes` contra Supabase local tras cargar el catálogo.

### Task 7: Componentes compartidos
- **ACTION**: crear `NativeSelect.tsx`, `CheckboxRow.tsx`, `BackLink.tsx`, `LinkRow.tsx` (+ tests de los dos primeros).
- **IMPLEMENT**:
  ```tsx
  // NativeSelect: misma anatomía que Field (Label + control + hint), useId
  type NativeSelectProps<T extends string> = { label: string; value: T; onChange: (value: T) => void;
    options: ReadonlyArray<{ value: T; label: string }>; groups?: ReadonlyArray<{ label: string; options: … }>; hint?: string }
  // <select className="h-11 w-full appearance-none rounded-control border border-field-border bg-background pl-3 pr-10 text-body focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-solid focus-visible:outline-ring">
  // + <ChevronDown className="pointer-events-none absolute right-3 size-5 text-muted-foreground" aria-hidden /> dentro de un div relative
  // groups → <optgroup> (alimentos agrupados por Proteína / Hidrato / Otro)
  ```
  ```tsx
  // CheckboxRow: <label className="flex min-h-12 items-center gap-3"> <input type="checkbox" className="size-[22px] rounded-check accent-primary" …/> <span className="text-body">{label}</span></label>
  ```
  ```tsx
  // BackLink: <Link to={to} className="-ml-2 inline-flex min-h-11 items-center gap-1 px-2 text-label text-muted-foreground rounded-control focus-visible:outline-…"><ChevronLeft className="size-4" aria-hidden/>{label}</Link>
  // LinkRow: <Link className="flex min-h-12 items-center gap-3 …"><Icon className="size-5" strokeWidth={1.9} aria-hidden/><span className="flex-1">{label}</span>{count !== undefined && <span className="tabular-nums text-muted-foreground">{count}</span>}<ChevronRight …/></Link>
  ```
- **MIRROR**: `Field.tsx` (anatomía, `useId`, `aria-describedby`), `Segmented.tsx` (clases de foco), `BottomNav.tsx` (iconos Lucide 1.9).
- **GOTCHA**: colores solo con tokens (`border-field-border`, `bg-background`, `text-muted-foreground`, `accent-primary`); nada de hex. En oscuro el `<select>` nativo necesita `color-scheme` — ya lo hereda si `index.css` lo define; si no, añadir `dark:[color-scheme:dark]` al select.
- **VALIDATE**: tests: el select cambia el valor con `userEvent.selectOptions`; la casilla alterna con un clic en el texto.

### Task 8: Páginas de alimentos
- **ACTION**: crear `src/pages/catalog/FoodsPage.tsx`, `FoodFormPage.tsx`, `UnitsEditor.tsx` (+ tests).
- **IMPLEMENT**:
  - **FoodsPage**: `useAuth` → `membership` (solo para `householdId`; no se mira el rol). Estado `foods | null`, `failed`, `query`, `category: 'all' | FoodCategory`. Carga con `fetchFoods` (patrón `ignore`). `BackLink` a Más. `PageHeader title="Alimentos" subtitle="{n} alimentos" action={<Button asChild size="icon" variant="outline" aria-label="Añadir alimento"><Link to={ROUTES.newFood}><Plus/></Link></Button>}`. Búsqueda `Field label="Buscar" type="search" placeholder="Pechuga, tomate…"`; `Segmented label="Tipo" options=[Todos, Proteína, Hidrato, Otro]`. Lista `<ul className="flex flex-col gap-2">` de `Card` compactas (`p-3`): nombre (`text-section`), línea `tabular-nums text-label text-muted-foreground` «110 kcal · P 23,1 · H 0 · G 1,9», `Badge` con la tienda y, si `isStaple`, `Badge` «Básico». La tarjeta entera es `Link` a `foodPath(id)`. Sin resultados: «No hay alimentos con «{query}».». Vacío (cualquier miembro): `Card` «Aún no tienes alimentos» + «Carga los de tu dieta y ajústalos después.» + `Button` «Cargar alimentos y platos» (llama `loadStarterCatalog`, muestra «Cargando…», refresca y si falla `role="alert"`). Error de carga: `<p role="alert">No hemos podido cargar los alimentos. Vuelve a intentarlo en un momento.</p>`.
  - **FoodFormPage**: `useParams<{ foodId?: string }>()`; si hay `foodId`, `fetchFoods` y buscar (no hace falta endpoint aparte; ~90 filas) → `foodToDraft`; si no existe → mensaje «Este alimento ya no existe.» + `BackLink`. Formulario: `Field` Nombre (`maxLength 80`); `Segmented` Tipo; sección «Por 100 g en crudo» con rejilla `grid grid-cols-2 gap-2` de cuatro `Field` (`inputMode="decimal"`, `autoComplete="off"`, etiquetas «Kcal», «Proteína (g)», «Hidratos (g)», «Grasa (g)»); si `kcalMismatch` (con los valores parseables) → aviso `role="status"` `bg-warning-soft text-warning-foreground rounded-card p-3` con icono `TriangleAlert`: «**Las kcal no cuadran** con las macros (≈ {calc} kcal). Revísalas si no es un caso especial.». `Segmented` Tienda (4) y Dónde se guarda (3). `CheckboxRow` «Básico de despensa (no entra en la compra)». `Field` «Máximo por ración (g)» con hint «Si una comida pide más, se añade el batido.» solo si `category === 'protein'`. `UnitsEditor`. Error `role="alert"`. Botones: `Guardar` (primario, ancho completo) y, al editar, `Borrar alimento` (`variant="destructive"`), con confirmación en línea («¿Borrar {nombre}? No se puede deshacer.» + `Borrar` / `Cancelar`), nunca `window.confirm`. Al guardar o borrar → `navigate(ROUTES.foods)`.
  - **UnitsEditor**: props `units`, `onChange`. Cada fila: `Field` «Unidad» (placeholder «tostada»), `Field` «Gramos» (`inputMode="decimal"`), botón icono 44 px `aria-label="Quitar {nombre || 'unidad'}"` con `Trash2`. Botón `variant="outline"` «Añadir unidad». Texto de ayuda: «Ejemplo: 1 tostada = 30 g. Se usa para las cantidades caseras de la dieta.».
- **MIRROR**: SERVICE_PATTERN, `MorePage.tsx` (RenameSection: estado `saving`, `error`, `useId` para `errorId`).
- **IMPORTS**: `useNavigate`, `useParams`, `Link` de `react-router`; iconos `Plus`, `Trash2`, `TriangleAlert` de `lucide-react`.
- **GOTCHA**:
  - Inmutabilidad: actualizar borradores con spread (`setDraft((d) => ({ ...d, units: d.units.map(...) }))`).
  - `Segmented` con 4 tiendas a 390 px: comprobar que «Carnicería» cabe; si no, usar `NativeSelect` para la tienda (decidir mirando la captura).
  - `Button asChild` + `Link` para el ＋ (shadcn admite `asChild` vía `Slot`).
- **VALIDATE**: tests: lista y filtro por texto sin acentos («platano» encuentra «Plátano») y por tipo; el viewer también ve ＋ y enlaces; vacío: carga y refresca (con rol admin y viewer); formulario valida y muestra mensajes; aviso de kcal aparece/desaparece; guardar llama `saveFood` con el input esperado y navega; error de RPC visible; borrar con confirmación.

### Task 9: Páginas de platos
- **ACTION**: crear `DishesPage.tsx`, `DishFormPage.tsx`, `IngredientEditor.tsx` (+ tests).
- **IMPLEMENT**:
  - **DishesPage**: como FoodsPage (sin filtro de tipo; con búsqueda). Tarjeta: nombre en `text-section`, `Badge` «Tanda · {fridgeDays} días en nevera» si `batchFriendly`, resumen `summarizeDish` en `text-label text-muted-foreground`. Vacío: «Aún no tienes platos. Créalos aquí o se añadirán al importar la dieta.» + `Button` «Nuevo plato».
  - **DishFormPage**: carga `fetchFoods` (para el selector) y, si edita, `fetchDish`. Si no hay alimentos → «Primero añade alimentos.» + enlace a Alimentos. `Field` Nombre; `CheckboxRow` «Apto para tanda»; `Field` «Días en nevera» (`inputMode="numeric"`, hint «Lo que aguanta cocinado.»). Sección «Ingredientes»: lista de `IngredientEditor` y `Button variant="outline"` «Añadir ingrediente». Guardar/Borrar como en alimentos; navegar a `ROUTES.dishes`.
  - **IngredientEditor** (panel `rounded-inner bg-secondary p-2.5 flex flex-col gap-2` = «person-panel» de DESIGN): `NativeSelect` Alimento con `groups` por categoría; `NativeSelect` Papel (`ROLE_LABEL`); si `peripheral` o `staple`: fila con `Field` Cantidad (`inputMode="decimal"`) + `NativeSelect` Unidad (opciones: `g` = `''` + unidades del alimento elegido, «tostada (30 g)»); si `peripheral`: `Segmented` Por ración/Por tanda y `CheckboxRow` «Cuenta en las kcal»; si `staple`: `CheckboxRow` «Cuenta en las kcal» (pensado para el AOVE). Línea informativa: «≈ {gramos} g» cuando hay unidad. Si el papel es `main_protein` y la categoría del alimento no es `protein` (o `main_carb` y no `carb`) → texto de ayuda en `text-label text-muted-foreground`: «Este alimento no está marcado como proteína.» (sin bloquear). Botón icono `Quitar {alimento}`. Al cambiar de alimento, resetear `unitId` a `''`.
- **MIRROR**: Task 8.
- **GOTCHA**: la `key` de React de cada ingrediente es `draft.key` (UUID local), nunca el índice, para que quitar uno no mezcle estados de inputs.
- **VALIDATE**: tests: render de un plato existente con sus ingredientes; cambiar papel muestra/oculta cantidad y base; añadir/quitar ingrediente; validación de periférico sin cantidad; guardar llama `saveDish` con `amount/unit/basis` null en principales; el viewer también ve enlaces y ＋.

### Task 10: Rutas y «Más»
- **ACTION**: actualizar `paths.ts`, `router.tsx`, `MorePage.tsx` (+ test).
- **IMPLEMENT**:
  ```ts
  // paths.ts — añadir dentro de ROUTES
  foods: '/mas/alimentos', newFood: '/mas/alimentos/nuevo', dishes: '/mas/platos', newDish: '/mas/platos/nuevo',
  // y fuera:
  export const foodPath = (id: string) => `${ROUTES.foods}/${id}`
  export const dishPath = (id: string) => `${ROUTES.dishes}/${id}`
  ```
  ```tsx
  // router.tsx — dentro de AppLayout.children, tras { path: 'mas', … }
  { path: 'mas/alimentos', element: <FoodsPage /> },
  { path: 'mas/platos', element: <DishesPage /> },
  { path: 'mas/alimentos/nuevo', element: <FoodFormPage /> },
  { path: 'mas/alimentos/:foodId', element: <FoodFormPage /> },
  { path: 'mas/platos/nuevo', element: <DishFormPage /> },
  { path: 'mas/platos/:dishId', element: <DishFormPage /> },
  // Sin RequireAdmin: el catálogo es compartido y lo edita cualquier miembro.
  ```
  - `MorePage`: entre la casa y la sesión, `<h2 className="pt-[18px] pb-2 text-section">Cocina</h2><Card className="gap-0 py-1"><LinkRow icon={Carrot} label="Alimentos" to={ROUTES.foods} /><LinkRow icon={CookingPot} label="Platos" to={ROUTES.dishes} /></Card>` (separador `border-t border-border` entre filas). Sin recuentos (evita dos consultas más en Más).
- **MIRROR**: router actual. No envolver en `RequireAdmin` (solo para ajustes globales de la casa).
- **GOTCHA**: `MorePage.test.tsx` renderiza sin router: al añadir `Link` hay que envolver el render en `MemoryRouter` (o `createMemoryRouter`), si no falla con «useHref() may be used only in the context of a <Router>». Comprobar que existen los iconos `Carrot` y `CookingPot` en la versión de `lucide-react` instalada (`node -e "console.log(Object.keys(require('lucide-react')).includes('CookingPot'))"`); alternativa `Soup`.
- **VALIDATE**: `npm test`; navegación manual: «Más» sigue activo en la barra inferior dentro de `/mas/alimentos` (NavLink sin `end`).

### Task 11: E2E
- **ACTION**: crear `e2e/helpers.ts` (mover `signUp` y añadir `createHousehold(page, houseName, memberName)`), actualizar `e2e/auth.spec.ts`, crear `e2e/catalog.spec.ts`.
- **IMPLEMENT** (`catalog.spec.ts`):
  1. Usuario 1 se registra, crea casa, va a Más → Alimentos, ve «Aún no tienes alimentos», pulsa «Cargar alimentos y platos» y ve «Pechuga de pollo».
  2. Busca «platano» → ve «Plátano».
  3. Abre Platos → «Lentejas con verduras y pollo» con badge «Tanda»; abre el plato y ve los ingredientes «Zanahoria» y «Patata».
  4. Crea «Tofu» (proteína, 76 kcal, 8 / 1,9 / 4,8, Mercadona, Nevera, unidad «bloque» = 200) → aparece en la lista con «76 kcal».
  5. Borrar «Pechuga de pollo» → mensaje «Lo usa algún plato…».
- **MIRROR**: `e2e/auth.spec.ts` (`stamp` con `testInfo.project.name` + `Date.now()`).
- **GOTCHA**: el E2E usa el build con `.env.local`; si quedó un `vite preview` en 4173, pararlo (ver `CLAUDE.md`). Supabase local debe estar arrancado y con las migraciones nuevas (`npm run db:reset`).
- **VALIDATE**: `npm run test:e2e` verde en el viewport móvil configurado.

### Task 12: Documentación y cierre de UI
- **ACTION**: actualizar `supabase/seed.sql` (comentario) y `CLAUDE.md` (una línea en Notas: «Datos de referencia que deben existir en producción (catálogo inicial) van en migraciones con RPC idempotente, no en `seed.sql`, que solo corre en local.» y la regla de FK compuestas `(household_id, x_id)` para tablas hijas). Comprobar Alimentos, editar alimento, Platos y editar plato a 390 px en claro y oscuro; pasar `/impeccable critique` sobre ellas.
- **VALIDATE**: capturas en `.claude/PRPs/reports/shots/` como en la fase 1.

---

## Testing Strategy

### Unit Tests

| Test | Input | Expected Output | Edge Case? |
|---|---|---|---|
| `parseDecimal` | `'12,5'`, `' 7 '`, `''`, `'1.2.3'`, `'abc'` | `12.5`, `7`, `null`, `null`, `null` | Sí |
| `formatNumber` | `23.1`, `0`, `110` | `'23,1'`, `'0'`, `'110'` | |
| `kcalMismatch` | pollo 110/23.1/0/1.9 | `false` | |
| `kcalMismatch` | 500 kcal con 10/10/10 | `true` | |
| `kcalMismatch` | café 2/0.1/0.3/0 | `false` (bajo el mínimo) | Sí |
| `gramsOf` | `(2, 30)`, `(150, null)` | `60`, `150` | |
| `matchesQuery` | `('Plátano', 'platano')`, `('Pechuga de pollo', 'pollo pech')`, `('Pera', '')` | `true`, `true`, `true` | Sí |
| `validateFoodDraft` | nombre vacío / 81 car. / kcal 950 / P+H+G 120 / unidad sin gramos / unidades repetidas | mensaje específico de cada caso | Sí |
| `validateFoodDraft` | borrador correcto con fila de unidad vacía | input sin esa unidad | Sí |
| `validateDishDraft` | sin ingredientes / sin alimento / repetido / dos principales / periférico sin cantidad / días 0 | mensaje específico | Sí |
| `validateDishDraft` | principal con cantidad escrita | se envía `amount: null` | Sí |
| `summarizeDish` | lentejas (6 ingredientes) | `'Pechuga de pollo · Lentejas · 4 más'` | |
| `catalogErrorMessage` | message con `foods_household_name_key`, `not_member`, desconocido, `null` | mensajes / genérico | Sí |
| `fetchFoods`/`fetchDishes` | filas snake_case | camelCase, unidades y ingredientes ordenados | |
| `deleteFood` | `data: []` | error de permisos | Sí |
| Páginas | ver Tasks 8-10 VALIDATE | | |

### Edge Cases Checklist
- [x] Catálogo vacío (cualquier miembro lo carga)
- [x] Nombres con acentos y mayúsculas (búsqueda y unicidad)
- [x] Decimales con coma
- [x] Macros imposibles (P+H+G > 100) y kcal incoherentes (aviso)
- [x] Borrar alimento o unidad en uso (FK)
- [x] Viewer escribe en su casa; intruso de otra casa no (RLS + `not_member`)
- [x] Hogar ajeno (RLS + FK compuesta)
- [x] Fallo de red al cargar/guardar (mensaje `role="alert"`, el formulario conserva lo escrito)
- [x] Cargar el catálogo dos veces (idempotente)
- [ ] Concurrencia: dos ediciones simultáneas del mismo plato — se acepta «último gana» (casa de dos personas, raro)

---

## Validation Commands

### Static Analysis
```bash
npm run typecheck
```
EXPECT: cero errores

```bash
npm run lint
```
EXPECT: cero avisos nuevos

### Database Validation
```bash
npm run db:reset
```
EXPECT: migraciones y seed aplicados sin errores

```bash
npm run db:test
```
EXPECT: todos los tests pgTAP en verde (fase 1 + catálogo + catálogo inicial)

```bash
npm run db:types
```
EXPECT: `src/types/database.ts` incluye `foods`, `food_units`, `dishes`, `dish_ingredients`, los 5 enums y las 3 RPC; `git diff` limpio tras regenerar dos veces

### Unit Tests
```bash
npm test
```
EXPECT: todo en verde

### Full Test Suite
```bash
npm run test:coverage
```
EXPECT: ≥ 80 % en líneas, funciones, ramas y sentencias

```bash
npm run build
```
EXPECT: build de producción correcto

### Browser Validation
```bash
npm run test:e2e
```
EXPECT: `auth.spec.ts` y `catalog.spec.ts` en verde

Preview `dev` (`.claude/launch.json`) a 390 px, claro y oscuro: Más, Alimentos (vacío y lleno), Editar alimento (con aviso de kcal), Platos, Editar plato.

### Manual Validation
- [ ] Como usuario 1: cargar catálogo → 191 alimentos y 5 platos; volver a pulsar no duplica (el botón ya no aparece porque hay alimentos)
- [ ] Editar «Atún al natural»: cambiar la lata a 56 g, guardar, reabrir → 56
- [ ] Crear plato «Tortilla francesa con atún» (Huevo principal, Atún periférico 1 lata por ración) y verlo en la lista
- [ ] Borrar un alimento usado → mensaje claro; borrar uno sin usar → desaparece
- [ ] Como pareja: ve las listas, crea un alimento y edita un plato (mismos permisos que usuario 1 en el catálogo)
- [ ] Todas las zonas táctiles ≥ 44 px; foco visible con teclado

---

## Acceptance Criteria
- [ ] Todas las tareas completadas
- [ ] Todos los comandos de validación pasan
- [ ] Tests escritos y en verde (unidad, pgTAP, E2E); cobertura ≥ 80 %
- [ ] Sin errores de tipos ni de lint
- [ ] Coincide con el diseño UX y con `DESIGN.md` (tokens, recipientes, 44/48 px, claro y oscuro)
- [ ] Señal del PRD: todos los alimentos de la dieta de ejemplo tienen macros y tienda; «Lentejas con verduras y pollo» tiene receta con sus periféricos

## Completion Checklist
- [ ] Código sigue los patrones descubiertos (`Result<T>`, mapeo snake→camel, `ignore` en efectos)
- [ ] Errores traducidos con `catalogErrorMessage`; ningún `throw` en la capa de datos
- [ ] Sin `console.*`
- [ ] Tests con el patrón `vi.hoisted` + `queryChain`
- [ ] Sin valores mágicos (constantes nombradas para límites y tolerancias)
- [ ] `CLAUDE.md` actualizado
- [ ] Sin alcance añadido (ver NOT Building)
- [ ] Autocontenido — sin preguntas durante la implementación

## Risks
| Risk | Likelihood | Impact | Mitigation |
|---|---|---|---|
| Conflictos con la fase 2 (en paralelo): `router.tsx`, `paths.ts`, `MorePage.tsx`, `database.ts`, orden de migraciones | A | M | Cambios acotados y aditivos; `database.ts` se regenera tras el merge (`npm run db:types`), no se resuelve a mano; timestamp de migración mayor que el último de `master` al mergear |
| Embedding PostgREST ambiguo con FK compuestas | M | M | Constraints con nombre; usar `tabla!constraint(...)` si aparece PGRST201; probar contra la base local en Task 6 |
| Valores nutricionales aproximados | M | M | Son editables; la nota «por 100 g en crudo» evita mezclar cocido/crudo; aviso de kcal incoherentes |
| `<select>` nativo en oscuro con fondo claro en Android | M | B | `color-scheme` oscuro en el select; comprobar en la captura de oscuro |
| Formulario de plato largo en móvil | M | M | Paneles compactos; solo se muestran los campos que aplican al papel |
| `Segmented` de 4 tiendas no cabe a 360 px | B | B | Cambiar a `NativeSelect` si se corta |

## Notes
- La fase 4 (importación) reutilizará `save_dish`/`save_food` para las recetas propuestas por la IA y buscará alimentos por nombre normalizado (`lower(name)`); por eso la unicidad es por nombre sin mayúsculas.
- La fase 5 leerá `max_serving_g`, `category` y los papeles `main_protein`/`main_carb`; la fase 7 leerá `default_store`, `default_location`, `is_pantry_staple`, `basis` y las unidades.
- La whey queda resuelta como alimento «Proteína whey» con unidad «cacito = 30 g» (pregunta abierta del PRD: marca y macros se ajustan editando el alimento).
- Cantidades `amount` admiten fracciones (`0.5` ud de pimiento) con `numeric(6,2)`.

### Platos que aparecen en las dietas
Recuento sobre 16 dietas distintas del nutricionista (19 PDF; 3 eran copias idénticas). Son platos para la fase 4; no se crean recetas ahora. Los recuentos son aproximados (un mismo plato aparece con variantes en cada dieta).

| Plato | Nº de dietas | ¿Apto para tanda? (sí/no/dudoso) |
|---|---|---|
| Tomate picado / picadillo con atún (o melva) | 10 | no |
| Revuelto o tortilla de huevo (jamón, atún, espárragos, gambas, pavo) | 10 | no |
| Crema o puré de calabacín con pollo | 7 | sí |
| Lentejas con verduras (y pollo, patata) | 6 | sí |
| Arroz tres delicias (casero) | 6 | dudoso |
| Hamburguesa de pollo o ternera a la plancha | 6 | no |
| Brocheta de pollo o gambas | 6 | no |
| Pasta integral con carne picada, atún o verduras | 6 | dudoso |
| Fajitas integrales (pollo, kebab, jamón cocido) | 5 | no |
| Ensalada de canónigos o lechuga con pollo, queso y verduras | 5 | no |
| Carne de kebab con patata asada o cocida | 4 | dudoso |
| Dorada al horno | 4 | no |
| Puchero con verduras, pollo y garbanzos | 3 | sí |
| Salmorejo con huevo duro y jamón | 3 | sí |
| Alitas de pollo (horno, barbacoa, freidora de aire) | 3 | no |
| Pinchitos de pollo | 3 | no |
| Pipirrana (con pulpo o dorada) | 3 | no |
| Salmón a la plancha con patatas cocidas | 2 | no |
| Potaje de garbanzos (con verduras o jibia) | 2 | sí |
| Faji-pizza integral | 2 | no |
| Pizza casera de base integral | 2 | no |
| Pisto de verduras casero | 2 | sí |
| Pollo al curry con arroz | 2 | sí |
| Paella | 2 | dudoso |
| Ensalada de lentejas | 2 | dudoso |
| Ensalada de pasta | 2 | dudoso |
| Gazpacho (vaso) | 2 | sí |
| Pollo asado con patatas | 2 | dudoso |
| Cazuela de patatas con pollo | 1 | sí |
| Sopa de calabacín con huevo cocido | 1 | sí |
