# Plan: Perfiles y objetivos (fase 2)

## Summary
Cada persona del hogar tiene un perfil (sexo, fecha de nacimiento, altura, actividad, objetivo y parámetros de macros) y un histórico de medidas (Tanita N para usuario 1, RENPHO para su pareja). Una función pura y testeada al 100 % calcula a partir del perfil y de la última medida el objetivo diario de kcal, proteína, grasa e hidratos. La pantalla Más muestra el objetivo de los dos lado a lado y cada persona tiene una pantalla de perfil. Cada persona edita su propio perfil y sus medidas; el admin puede además editar los de la otra persona. Lo único exclusivo del admin son los ajustes globales de la casa.

## User Story
Como persona del hogar (usuario 1 o su pareja), quiero apuntar mis medidas y mi objetivo, para que la app calcule cuántas kcal y gramos de macros nos tocan al día a mi pareja y a mí.

## Problem → Solution
Hoy el objetivo diario se calcula a ojo y la nutricionista no da kcal → la app guarda medidas y perfil por persona y deriva un objetivo reproducible (Katch-McArdle con masa magra, o Mifflin-St Jeor si falta el % de grasa) que la fase 5 usará para escalar los gramos de cada plato.

## Metadata
- **Complexity**: Large
- **Source PRD**: `.claude/PRPs/prds/gestion-dieta-y-stock.prd.md`
- **PRD Phase**: 2 — Perfiles y objetivos (en paralelo con la fase 3, Catálogo de alimentos)
- **Estimated Files**: ~20 (12 nuevos, 6 modificados, tipos regenerados)

---

## UX Design

### Before
```
┌──────────────────────────────┐
│ Más                          │
│ ── Casa del usuario 1 ─────────  │
│ ● usuario 1 (tú)    Administra  │
│ ● Pareja         Consulta    │
│ [Código] [Cambiar nombre]    │
│ ── Sesión ─────────────────  │
│ [Cerrar sesión]              │
└──────────────────────────────┘
No existe ningún dato de perfil ni medidas.
```

### After
```
Más                                  /mas/perfil/:userId (propio)
┌──────────────────────────────┐     ┌──────────────────────────────┐
│ Más                          │     │ usuario 1                       │
│ ── Objetivo diario ────────  │     │ Objetivo diario              │
│ ┌────────────┐┌────────────┐ │     │ ┌──────────────────────────┐ │
│ │● usuario 1   ›││● Pareja   ›│ │     │ │ 1.928 kcal               │ │
│ │ 1.928 kcal ││ Falta el   │ │     │ │ P 160g · G 64g · H 178g  │ │
│ │ P160 G64   ││ perfil     │ │     │ │ Cómo sale: masa magra    │ │
│ │ H178 g     ││            │ │     │ │ 64 kg → basal 1.752 ×    │ │
│ └────────────┘└────────────┘ │     │ │ 1,375 → −20 %            │ │
│ ── Casa del usuario 1 ───────── │     │ └──────────────────────────┘ │
│ ...                          │     │ ── Perfil ───────────────    │
└──────────────────────────────┘     │ Sexo [Mujer|Hombre]          │
                                     │ Nacimiento [____] Altura [__]│
                                     │ Actividad [select]           │
                                     │ Objetivo [Perder|Mant.|Ganar]│
                                     │ Ajuste % · Proteína g/kg ·   │
                                     │ Grasa g/kg   [Guardar]       │
                                     │ ── Medidas ─── [+ Nueva]     │
                                     │ 24 oct 2026  82,4 kg  21,3 % │
                                     │ 10 oct 2026  83,1 kg  22,0 % │
                                     └──────────────────────────────┘
```
Quien puede editar (la propia persona o el admin) ve los formularios. Solo se ve en lectura el perfil de **otra** persona cuando no eres admin (la pareja mirando el del usuario 1): valores en texto, sin formularios, y la nota «Solo {nombre} puede cambiar sus datos.».

### Interaction Changes
| Touchpoint | Before | After | Notes |
|---|---|---|---|
| Más | Casa y sesión | Nueva sección «Objetivo diario» arriba con dos paneles por persona lado a lado | Cada panel es un enlace (≥ 44 px) a su perfil |
| `/mas/perfil/:userId` | No existe | Objetivo con desglose, perfil, histórico de medidas | Edita la propia persona y el admin; el resto lee |
| Nueva medida | — | Formulario en línea en la tarjeta «Medidas» | Fecha por defecto hoy; decimales con coma |
| Editar/borrar medida | — | Tocar una fila → mismo formulario con «Guardar» y «Borrar» | Borrar pide confirmar en el propio botón (segundo toque) |
| Sin datos | — | «Falta el perfil» / «Añade una medida» en el panel | Nunca se muestra un objetivo inventado |

---

## Mandatory Reading

| Priority | File | Lines | Why |
|---|---|---|---|
| P0 | `DESIGN.md` | all | Tokens, panel por persona, Name-Beside-Color, cifras tabulares, campos, segmentado |
| P0 | `PRODUCT.md` | all | Voz (tuteo breve), principios «dos personas lado a lado» |
| P0 | `CLAUDE.md` | all | Comandos, plantilla RLS, gotchas (shadcn, happy-dom, puertos 563xx) |
| P0 | `supabase/migrations/20261031201226_households.sql` | 1-177 | Plantilla RLS, helpers `private.is_household_*`, estilo de grants |
| P0 | `supabase/tests/households_rls.test.sql` | 1-76 | Estructura pgTAP, `pg_temp.login`, `is_empty` para RLS silencioso |
| P0 | `src/lib/household.ts` | 1-135 | `Result<T>`, `failure`, validación previa, mapeo snake→camel, «RLS no actualiza filas» |
| P0 | `src/lib/household.test.ts` | 1-197 | Mock de `supabase`, `queryChain` |
| P0 | `src/pages/MorePage.tsx` | 1-170 | Secciones con `h2.text-section` + `Card`, carga con `ignore`, admin vs viewer |
| P1 | `src/pages/MorePage.test.tsx` | 1-80 | Mock de `useAuth` y de la capa de datos con `importOriginal` |
| P1 | `src/components/Field.tsx`, `Segmented.tsx`, `PersonDot.tsx`, `PageHeader.tsx` | all | Componentes a reutilizar |
| P1 | `src/routes/paths.ts`, `src/routes/router.tsx` | all | Dónde colgar la ruta nueva |
| P1 | `src/auth/authContext.ts`, `src/auth/guards.tsx` | all | Forma de `useAuth()`; `RequireAdmin` existe pero no se usa |
| P2 | `e2e/auth.spec.ts` | 1-60 | Flujo de alta de casa en E2E |
| P2 | `src/index.css` | 160-215 | Utilidades `text-display/title/section/body/label/quantity` |

## External Documentation

| Topic | Source | Key Takeaway |
|---|---|---|
| Katch-McArdle | Decisión del PRD («Resolved Questions») | BMR = 370 + 21,6 × masa magra (kg); masa magra = peso × (1 − %grasa/100) |
| Mifflin-St Jeor | Mifflin et al., 1990 (fórmula estándar) | BMR = 10·peso + 6,25·altura(cm) − 5·edad + 5 (hombre) / −161 (mujer). Solo de respaldo si la medida no trae % de grasa |
| Factores de actividad | PRD | sedentario 1,2 · ligero 1,375 · moderado 1,55 · alto 1,725 |
| supabase-js upsert | Docs supabase-js `upsert({...}, { onConflict })` | Con RLS sin permiso, upsert/update devuelven 0 filas sin error → comprobar `data.length` |

No hace falta más investigación externa: el resto son patrones internos.

---

## Patterns to Mirror

### NAMING_CONVENTION
```ts
// SOURCE: src/lib/household.ts:6-25
export type Membership = { householdId: string; householdName: string; role: HouseholdRole; displayName: string }
const HOUSEHOLD_NAME_MAX = 60
```
Tipos de dominio en camelCase, columnas SQL en snake_case, constantes en UPPER_SNAKE, funciones `fetchX`/`saveX`/`deleteX`. Enums SQL en inglés (`household_role`), textos de UI en español.

### ERROR_HANDLING
```ts
// SOURCE: src/lib/household.ts:20-37,121-135
type Result<T> = { data: T; error: null } | { data: null; error: { message: string } }
const failure = (message: string) => ({ data: null, error: { message } })
...
if (error) return failure('No se ha podido guardar el nombre. Inténtalo de nuevo.')
// RLS no lanza error cuando no eres admin: simplemente no actualiza ninguna fila.
if (data.length === 0) return failure('Solo quien administra la casa puede cambiar esto.')
```
Validar en cliente antes de llamar a Supabase; los errores de escritura se traducen a frases de usuario; los de lectura se propagan y la página muestra un `role="alert"`.

### LOGGING_PATTERN
No hay logging en el cliente (ni `console.*`). Los errores se muestran en la UI con `role="alert"`. No añadir logs.

### REPOSITORY_PATTERN
```ts
// SOURCE: src/lib/household.ts:68-86
const { data, error } = await supabase
  .from('household_members')
  .select('user_id, role, display_name, color')
  .eq('household_id', householdId)
  .order('joined_at')
if (error) return failure(error.message)
return { data: data.map((row) => ({ userId: row.user_id, ... })), error: null }
```
Columnas explícitas en cada `select`, mapeo a tipo de dominio, nunca devolver filas crudas.

### SERVICE_PATTERN (página con carga)
```tsx
// SOURCE: src/pages/MorePage.tsx:101-116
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

### RLS_PATTERN
```sql
-- SOURCE: supabase/migrations/20261031201226_households.sql:55-75
create policy "Miembros ven su hogar" on public.households
  for select to authenticated
  using ((select private.is_household_member(id)));
```

### TEST_STRUCTURE
```ts
// SOURCE: src/lib/household.test.ts:1-25
const { from, rpc } = vi.hoisted(() => ({ from: vi.fn(), rpc: vi.fn() }))
vi.mock('@/lib/supabase', () => ({ supabase: { from, rpc } }))
function queryChain(result: unknown) {
  const chain: Record<string, unknown> = {}
  for (const method of ['select', 'eq', 'order', 'update', 'maybeSingle']) chain[method] = vi.fn(() => chain)
  chain.then = (resolve: (value: unknown) => unknown) => Promise.resolve(result).then(resolve)
  return chain
}
```
Para la nueva capa añadir `'upsert', 'insert', 'delete'` a la lista de métodos. Tests en español, `describe` por función, sin `globals` (importar de `vitest`).

### UI_PATTERN (sección + tarjeta + admin/viewer)
```tsx
// SOURCE: src/pages/MorePage.tsx:122-146
<h2 className="pt-[18px] pb-2 text-section">{membership.householdName}</h2>
<Card>
  ...
  {!isAdmin && adminName && (
    <p className="border-t border-border pt-3 text-body text-muted-foreground">Solo {adminName} puede cambiar los datos de casa.</p>
  )}
</Card>
```

---

## Decisiones de diseño tomadas en este plan

| Tema | Decisión | Motivo |
|---|---|---|
| Quién edita perfil y medidas | **La propia persona** (también la pareja, con rol `viewer`) **y el admin** para cualquiera del hogar. Leer: cualquier miembro | Corrección del usuario (01-11-2026): la pareja hace lo mismo que usuario 1 sobre su perfil; solo los ajustes globales de la casa son del admin |
| A quién pertenece un perfil | A un **miembro del hogar** (`household_id, user_id` con FK compuesta a `household_members`) | La pareja ya tiene cuenta; la FK garantiza que el perfil es de alguien de esa casa. Si la pareja aún no se ha unido, su panel no aparece |
| Edad | Se guarda `birth_date`, la edad se calcula a la fecha de cálculo | La edad cambia sola |
| Fórmula | Katch-McArdle si la última medida tiene % de grasa; si no, Mifflin-St Jeor | El PRD fija Katch; Mifflin cubre medidas solo con peso |
| Qué medida se usa | La de `measured_on` más reciente | Simple y predecible |
| Objetivo calculado | **No se guarda**: se deriva en cliente con `computeDailyTarget()` | Es una función de datos ya guardados; la fase 5 la importa |
| Ajuste por objetivo | Columna `goal_adjustment_pct` editable; al cambiar de objetivo en el formulario se rellena el valor por defecto (−20 / 0 / +10) | «% por objetivo, editable por perfil» |
| Hidratos negativos | Se recortan a 0 g y se marca `carbsClamped` → aviso calabaza «La proteína y la grasa ya cubren tus kcal» | Nunca mostrar cantidades absurdas |
| Medidas por día | Una por persona y día (`unique (household_id, user_id, measured_on)`) | Usuario 1 introduce la Tanita N de cada sesión |
| Campos de medida | peso (obligatorio), % grasa, masa muscular, masa ósea, % agua, grasa visceral, kcal del aparato (referencia), cintura, cadera, notas | Campos comunes de Tanita N y RENPHO; sin segmentales |
| Origen | enum `measurement_source`: `tanita`, `renpho`, `manual` | Distinguir de dónde viene la cifra |
| Redondeo | Cálculo interno sin redondear; la salida redondea kcal y gramos a entero | La fase 5 trabaja con enteros visibles coherentes |

---

## Files to Change

| File | Action | Justification |
|---|---|---|
| `supabase/migrations/<ts>_profiles.sql` | CREATE | Enums, `person_profiles`, `body_measurements`, RLS, grants |
| `supabase/tests/profiles_rls.test.sql` | CREATE | pgTAP: aislamiento, propio vs ajeno, admin, FK y checks |
| `src/types/database.ts` | UPDATE (regenerar) | `npm run db:types` |
| `src/lib/result.ts` | CREATE | `Result<T>` y `failure` compartidos (household.ts se deja intacto, ver Notes) |
| `src/lib/targets.ts` | CREATE | Cálculo puro de objetivo diario |
| `src/lib/targets.test.ts` | CREATE | 100 % de cobertura del cálculo |
| `src/lib/decimal.ts` | CREATE | `parseDecimal` («80,5» → 80.5) y `formatDecimal` (es-ES) |
| `src/lib/decimal.test.ts` | CREATE | |
| `src/lib/profiles.ts` | CREATE | Capa de datos: perfiles y medidas con validación |
| `src/lib/profiles.test.ts` | CREATE | |
| `src/components/SelectField.tsx` | CREATE | `<select>` nativo con la misma etiqueta/ayuda/estilo que `Field` |
| `src/components/TargetSummary.tsx` | CREATE | Panel de objetivo por persona (Más) y bloque con desglose (perfil) |
| `src/components/TargetSummary.test.tsx` | CREATE | |
| `src/pages/ProfilePage.tsx` | CREATE | Pantalla de perfil + medidas |
| `src/pages/ProfilePage.test.tsx` | CREATE | |
| `src/pages/profile/ProfileForm.tsx` | CREATE | Formulario de perfil |
| `src/pages/profile/MeasurementForm.tsx` | CREATE | Formulario de medida (alta/edición/borrado) |
| `src/pages/profile/MeasurementList.tsx` | CREATE | Histórico |
| `src/pages/MorePage.tsx` | UPDATE | Sección «Objetivo diario» |
| `src/pages/MorePage.test.tsx` | UPDATE | Mock de la nueva capa y casos de la sección |
| `src/routes/paths.ts` | UPDATE | `profile` + `profilePath(userId)` |
| `src/routes/router.tsx` | UPDATE | Ruta `mas/perfil/:userId` |
| `e2e/profiles.spec.ts` | CREATE | Flujo completo admin + viewer |

## NOT Building

- Reparto entre comidas, escalado de gramos, comodín del batido y sus ajustes de perfil (fase 5 añadirá las columnas que necesite).
- Horarios de comidas por perfil (fases 9/10).
- Gráficas de evolución (Could del PRD).
- Medidas segmentales, perímetros más allá de cintura y cadera, varias medidas por día.
- Importar medidas desde PDF o Health Connect (fase 12).
- Perfiles de personas sin cuenta o más de dos personas.
- Que la pareja edite el perfil del usuario 1 (cada uno edita el suyo; solo el admin edita el de otra persona).
- Seed de datos (el `seed.sql` lo toca la fase 3; no modificarlo).

---

## Step-by-Step Tasks

### Task 1: Migración `profiles`
- **ACTION**: `npx supabase migration new profiles` (requiere `npm run db:start` con Docker Desktop arrancado) y escribir el SQL.
- **IMPLEMENT**:
  ```sql
  -- Fase 2: perfil por persona y histórico de medidas. El objetivo diario no se guarda:
  -- se calcula en el cliente (src/lib/targets.ts) a partir del perfil y de la última medida.
  create type public.sex as enum ('female', 'male');
  create type public.activity_level as enum ('sedentary', 'light', 'moderate', 'high');
  create type public.body_goal as enum ('lose_fat', 'maintain', 'gain_muscle');
  create type public.measurement_source as enum ('tanita', 'renpho', 'manual');

  create table public.person_profiles (
    household_id uuid not null references public.households (id) on delete cascade,
    user_id uuid not null,
    sex public.sex not null,
    birth_date date not null check (birth_date >= '1900-01-01'),
    height_cm numeric(4,1) not null check (height_cm between 100 and 250),
    activity_level public.activity_level not null default 'light',
    goal public.body_goal not null default 'maintain',
    goal_adjustment_pct numeric(4,1) not null default 0 check (goal_adjustment_pct between -40 and 40),
    protein_g_per_kg numeric(3,1) not null default 2.0 check (protein_g_per_kg between 0.8 and 3.5),
    fat_g_per_kg numeric(3,1) not null default 0.8 check (fat_g_per_kg between 0.3 and 2.0),
    updated_at timestamptz not null default now(),
    primary key (household_id, user_id),
    foreign key (household_id, user_id) references public.household_members (household_id, user_id) on delete cascade
  );
  ```
  No usar `current_date` en un CHECK (no es inmutable: la restricción cambiaría con el tiempo). «La fecha no puede ser futura» se valida en el cliente.

  ```sql
  create table public.body_measurements (
    id uuid primary key default gen_random_uuid(),
    household_id uuid not null references public.households (id) on delete cascade,
    user_id uuid not null,
    measured_on date not null,
    source public.measurement_source not null default 'manual',
    weight_kg numeric(5,2) not null check (weight_kg between 20 and 350),
    body_fat_pct numeric(4,1) check (body_fat_pct between 2 and 75),
    muscle_mass_kg numeric(5,2) check (muscle_mass_kg between 5 and 200),
    bone_mass_kg numeric(4,2) check (bone_mass_kg between 0.5 and 10),
    water_pct numeric(4,1) check (water_pct between 20 and 85),
    visceral_fat numeric(3,1) check (visceral_fat between 1 and 59),
    device_bmr_kcal integer check (device_bmr_kcal between 500 and 6000),
    waist_cm numeric(4,1) check (waist_cm between 30 and 250),
    hip_cm numeric(4,1) check (hip_cm between 30 and 250),
    notes text check (char_length(notes) <= 200),
    created_at timestamptz not null default now(),
    unique (household_id, user_id, measured_on),
    foreign key (household_id, user_id) references public.household_members (household_id, user_id) on delete cascade
  );
  create index body_measurements_household_id_idx on public.body_measurements (household_id);
  create index body_measurements_member_date_idx on public.body_measurements (household_id, user_id, measured_on desc);
  ```
  `person_profiles` ya tiene índice por PK (empieza por `household_id`): no hace falta otro.

  RLS: lee cualquier miembro; escribe la propia persona o el admin. Helper nuevo (mismo estilo que los de la fase 1):
  ```sql
  -- La propia persona edita sus datos; el admin, los de cualquiera del hogar.
  create function private.can_edit_person(hid uuid, uid uuid) returns boolean
  language sql stable security definer set search_path = '' as $$
    select exists (
      select 1 from public.household_members m
      where m.household_id = hid and m.user_id = (select auth.uid())
        and (m.role = 'admin' or uid = (select auth.uid()))
    );
  $$;
  revoke execute on function private.can_edit_person(uuid, uuid) from public, anon;
  grant execute on function private.can_edit_person(uuid, uuid) to authenticated;

  alter table public.person_profiles enable row level security;
  create policy "Miembros ven los perfiles de su hogar" on public.person_profiles
    for select to authenticated using ((select private.is_household_member(household_id)));
  create policy "Cada persona o el admin crea el perfil" on public.person_profiles
    for insert to authenticated with check ((select private.can_edit_person(household_id, user_id)));
  create policy "Cada persona o el admin edita el perfil" on public.person_profiles
    for update to authenticated
    using ((select private.can_edit_person(household_id, user_id)))
    with check ((select private.can_edit_person(household_id, user_id)));
  create policy "Cada persona o el admin borra el perfil" on public.person_profiles
    for delete to authenticated using ((select private.can_edit_person(household_id, user_id)));
  -- Igual para body_measurements ("... medidas ...").
  ```
  Sin grant de UPDATE sobre `household_id` ni `user_id` (ver grants abajo): nadie puede «mover» una fila a otra persona u otro hogar.
  Trigger `updated_at`:
  ```sql
  create function private.touch_updated_at() returns trigger
  language plpgsql set search_path = '' as $$
  begin
    new.updated_at := now();
    return new;
  end;
  $$;
  create trigger person_profiles_touch before update on public.person_profiles
    for each row execute function private.touch_updated_at();
  ```
  Grants (mismo estilo que la fase 1):
  ```sql
  revoke all on public.person_profiles from anon, authenticated;
  revoke all on public.body_measurements from anon, authenticated;
  grant select, insert, delete on public.person_profiles to authenticated;
  grant select, insert, delete on public.body_measurements to authenticated;
  grant update (sex, birth_date, height_cm, activity_level, goal, goal_adjustment_pct, protein_g_per_kg, fat_g_per_kg)
    on public.person_profiles to authenticated;
  grant update (measured_on, source, weight_kg, body_fat_pct, muscle_mass_kg, bone_mass_kg, water_pct, visceral_fat,
    device_bmr_kcal, waist_cm, hip_cm, notes) on public.body_measurements to authenticated;
  revoke execute on function private.touch_updated_at() from public, anon;
  ```
- **MIRROR**: RLS_PATTERN; comentarios en español como en la migración de la fase 1.
- **GOTCHA**: la migración de la fase 1 hizo `grant execute on all functions in schema private` en su momento; las funciones nuevas no lo heredan, pero un trigger no necesita EXECUTE del usuario. No llamar `private.touch_updated_at` desde RLS. `updated_at` lo pone el trigger, por eso no tiene grant de UPDATE.
- **GOTCHA**: la fase 3 crea otra migración en paralelo; no tocar tablas ni enums suyos, y no editar `seed.sql`.
- **VALIDATE**: `npm run db:reset` sin errores; `npx supabase db lint` sin errores.

### Task 2: Tests pgTAP de RLS
- **ACTION**: crear `supabase/tests/profiles_rls.test.sql`.
- **IMPLEMENT**: misma cabecera que `households_rls.test.sql` (usuarios 1111/2222/3333, `pg_temp.login`, admin crea casa, viewer se une con el código). Aserciones (≈ 12, ajustar `plan(n)`):
  1. admin inserta su perfil (`lives_ok`).
  2. admin inserta una medida del viewer (`lives_ok`): el admin puede con cualquiera.
  3. viewer inserta su propio perfil (`lives_ok`).
  4. viewer inserta y edita su propia medida (`lives_ok` ×2).
  5. viewer `update person_profiles set height_cm = 150 where user_id = <admin> returning user_id` → `is_empty`.
  6. viewer inserta una medida con `user_id = <admin>` → `throws_ok(..., '42501')`.
  7. viewer `delete from body_measurements where user_id = <admin> returning id` → `is_empty`.
  8. viewer `update body_measurements set user_id = <admin>` → `throws_ok(..., '42501')` (sin grant de columna).
  9. medida duplicada el mismo día → `throws_ok(..., '23505')`.
  10. `height_cm = 300` → `throws_ok(..., '23514')`.
  11. el admin inserta un perfil para el intruso (no miembro) en su hogar → `throws_ok(..., '23503')`.
  12. viewer ve los 2 perfiles (`is(count, 2)`).
  13. intruso no ve perfiles ni medidas (`is_empty` ×2) ni puede insertar en ese hogar (`42501`).
- **MIRROR**: TEST_STRUCTURE de `households_rls.test.sql`.
- **GOTCHA**: el intruso no puede crear casa antes del test 12 o vería la suya — no hace falta que tenga casa. Para el test 6 usa `current_setting('test.hid')` como en el test de la fase 1.
- **VALIDATE**: `npm run db:test` → todas las aserciones de ambos ficheros pasan.

### Task 3: Tipos generados
- **ACTION**: `npm run db:types`.
- **GOTCHA**: en Windows la redirección `>` de npm puede escribir UTF-16 o con BOM si se ejecuta desde PowerShell 5; ejecutar con `npm run` (usa cmd) y comprobar que el fichero empieza por `export type Json`. La fase 3 también regenera este fichero: al fusionar, **no** resolver el conflicto a mano, regenerar con las dos migraciones aplicadas.
- **VALIDATE**: `npm run typecheck`.

### Task 4: `result.ts` y `decimal.ts`
- **ACTION**: crear utilidades compartidas.
- **IMPLEMENT**:
  ```ts
  // src/lib/result.ts
  export type Failure = { data: null; error: { message: string } }
  export type Result<T> = { data: T; error: null } | Failure
  export const failure = (message: string): Failure => ({ data: null, error: { message } })
  export const success = <T>(data: T): Result<T> => ({ data, error: null })
  ```
  ```ts
  // src/lib/decimal.ts
  // Acepta «80,5», «80.5» y espacios. Devuelve null si no es un número finito.
  export function parseDecimal(value: string): number | null
  // Formato es-ES con hasta `digits` decimales: 82.4 → «82,4»; 1928 → «1.928».
  export function formatDecimal(value: number, digits = 1): string
  ```
  `formatDecimal` con `Intl.NumberFormat('es-ES', { maximumFractionDigits: digits, useGrouping: true })`. Ojo: en es-ES, `Intl` no agrupa números de 4 cifras por defecto (`useGrouping: 'auto'` → «1928»). Usar `useGrouping: 'always'` para «1.928».
- **VALIDATE**: `decimal.test.ts` cubre coma, punto, vacío, texto, `Infinity`, agrupación de miles.

### Task 5: Cálculo del objetivo (`src/lib/targets.ts`)
- **ACTION**: función pura, sin imports de Supabase.
- **IMPLEMENT**:
  ```ts
  export type Sex = 'female' | 'male'
  export type ActivityLevel = 'sedentary' | 'light' | 'moderate' | 'high'
  export type BodyGoal = 'lose_fat' | 'maintain' | 'gain_muscle'

  export const ACTIVITY_FACTOR: Record<ActivityLevel, number> = { sedentary: 1.2, light: 1.375, moderate: 1.55, high: 1.725 }
  export const DEFAULT_GOAL_ADJUSTMENT_PCT: Record<BodyGoal, number> = { lose_fat: -20, maintain: 0, gain_muscle: 10 }
  export const DEFAULT_PROTEIN_G_PER_KG = 2
  export const DEFAULT_FAT_G_PER_KG = 0.8
  const KCAL_PER_G = { protein: 4, fat: 9, carbs: 4 } as const

  export type TargetInput = {
    sex: Sex; birthDate: string /* YYYY-MM-DD */; heightCm: number
    activityLevel: ActivityLevel; goalAdjustmentPct: number
    proteinGPerKg: number; fatGPerKg: number
    weightKg: number; bodyFatPct: number | null
  }
  export type DailyTarget = {
    kcal: number; proteinG: number; fatG: number; carbsG: number  // enteros
    method: 'katch_mcardle' | 'mifflin_st_jeor'
    leanMassKg: number | null; bmrKcal: number; tdeeKcal: number  // redondeados para el desglose
    carbsClamped: boolean
  }

  export function ageOn(birthDate: string, on: Date): number   // años cumplidos
  export function computeDailyTarget(input: TargetInput, on: Date): DailyTarget
  ```
  Lógica:
  1. Si `bodyFatPct !== null`: `lean = weight × (1 − fat/100)`, `bmr = 370 + 21.6 × lean`, método Katch.
  2. Si no: Mifflin con `ageOn(birthDate, on)`; `+5` hombre, `−161` mujer.
  3. `tdee = bmr × ACTIVITY_FACTOR[level]`; `kcal = tdee × (1 + adj/100)`.
  4. `protein = pPerKg × weight`, `fat = fPerKg × weight`, `carbs = (kcal − 4p − 9f) / 4`; si `< 0` → 0 y `carbsClamped = true`.
  5. Redondear solo en la salida (`Math.round`).
  `ageOn` compara mes/día en UTC a partir de la cadena (sin `new Date('YYYY-MM-DD')` local, que en España puede caer el día anterior): partir la cadena por `-`.

  Más un selector para la capa de UI:
  ```ts
  // Elige la medida más reciente; null si falta perfil o medida, con el motivo.
  export type TargetStatus =
    | { status: 'ready'; target: DailyTarget; measuredOn: string }
    | { status: 'missingProfile' }
    | { status: 'missingMeasurement' }
  export function targetFor(profile: Profile | null, measurements: Measurement[], on: Date): TargetStatus
  ```
  (`Profile`/`Measurement` se importan como tipos de `@/lib/profiles` — `import type`, sin ciclo en runtime.)
- **GOTCHA**: no usar `Date.now()` dentro: la fecha entra por parámetro (tests deterministas).
- **VALIDATE**: `targets.test.ts` con estos vectores (calculados a mano):
  | Caso | Entrada | Esperado |
  |---|---|---|
  | Katch, perder grasa | 80 kg, 20 % grasa, ligero, −20 %, 2 / 0,8 | lean 64; BMR 1752 (1752,4); TDEE 2410 (2409,55); kcal 1928; P 160; G 64; H 178 |
  | Mifflin, mujer, mantener | 60 kg, sin grasa, 165 cm, 30 años, moderado, 0 % | BMR 1320 (1320,25); kcal 2046; P 120; G 48; H 284 |
  | Mifflin, hombre | 80 kg, 180 cm, 40 años, sedentario, 0 % | BMR 1730 (800+1125−200+5); kcal 2076 |
  | Ganar músculo | Katch 70 kg, 15 %, alto, +10 % | lean 59,5; BMR 1655,2; kcal 3141 (1655,2×1,725×1,1=3140,74) |
  | Hidratos recortados | 120 kg, 10 %, sedentario, −40 %, 3,5 / 0,8 | carbsG 0, carbsClamped true |
  | `ageOn` | nacido 1990-11-02, el 2026-11-01 | 35; el 2026-11-02 → 36; 29-feb |
  | `targetFor` | sin perfil / sin medidas / dos medidas desordenadas | missingProfile / missingMeasurement / usa la de fecha mayor |
  Cobertura del fichero: 100 % (`npm run test:coverage`).

### Task 6: Capa de datos (`src/lib/profiles.ts`)
- **ACTION**: CRUD de perfiles y medidas con validación previa.
- **IMPLEMENT**:
  ```ts
  export type Profile = { userId: string; sex: Sex; birthDate: string; heightCm: number; activityLevel: ActivityLevel;
    goal: BodyGoal; goalAdjustmentPct: number; proteinGPerKg: number; fatGPerKg: number }
  export type Measurement = { id: string; userId: string; measuredOn: string; source: MeasurementSource;
    weightKg: number; bodyFatPct: number | null; muscleMassKg: number | null; boneMassKg: number | null;
    waterPct: number | null; visceralFat: number | null; deviceBmrKcal: number | null;
    waistCm: number | null; hipCm: number | null; notes: string | null }
  export type MeasurementDraft = Omit<Measurement, 'id' | 'userId'>

  export async function fetchProfiles(householdId: string): Promise<Result<Profile[]>>
  export async function fetchMeasurements(householdId: string, userId?: string): Promise<Result<Measurement[]>>  // order measured_on desc
  export async function saveProfile(householdId: string, profile: Profile): Promise<Result<Profile>>          // upsert onConflict 'household_id,user_id'
  export async function saveMeasurement(householdId: string, userId: string, draft: MeasurementDraft, id?: string): Promise<Result<Measurement>>  // insert o update
  export async function deleteMeasurement(id: string): Promise<Result<string>>
  export function validateProfile(profile: Profile, today: string): Result<Profile>
  export function validateMeasurement(draft: MeasurementDraft, today: string): Result<MeasurementDraft>
  ```
  - Los tipos `Sex`, `ActivityLevel`, `BodyGoal` se definen en `targets.ts`; aquí `MeasurementSource = Database['public']['Enums']['measurement_source']`. Comprobar que coinciden con los enums generados (asignación tipada en el mapeo).
  - Validación con los mismos rangos que los CHECK de la migración (constantes `HEIGHT_CM = { min: 100, max: 250 }`, etc.) y mensajes en español: «La altura va de 100 a 250 cm.», «La fecha no puede ser futura.», «Apunta el peso.».
  - Postgres `numeric` llega como `number` en supabase-js (lo serializa PostgREST como número JSON); mapear con `Number(row.x)` igualmente por si llega como string, y `null` se conserva.
  - Errores de escritura: `23505` → «Ya hay una medida ese día. Edítala en el histórico.»; resto → «No se ha podido guardar. Inténtalo de nuevo.»; 0 filas o `42501` → «Solo puedes cambiar tus propios datos.».
- **MIRROR**: REPOSITORY_PATTERN, ERROR_HANDLING. Importar `Result`/`failure`/`success` de `@/lib/result`.
- **GOTCHA**: en `upsert` pasar `.select(<columnas>)` para recibir filas y detectar el caso RLS (0 filas). En un `insert` bloqueado por RLS supabase-js **sí** devuelve error (`42501`) → mapearlo al mismo mensaje «Solo puedes cambiar tus propios datos.».
- **VALIDATE**: `profiles.test.ts` con `queryChain` (añadir `upsert`, `insert`, `delete`): mapeo, propagación de errores, validación sin llamar a Supabase, 23505, 42501, 0 filas.

### Task 7: `SelectField`
- **ACTION**: componente análogo a `Field` para un `<select>` nativo.
- **IMPLEMENT**: props `label`, `hint?`, `options: ReadonlyArray<{ value: T; label: string }>`, `value`, `onChange(value: T)`. Clases del `Input` de `components/ui/input.tsx` (altura 44 px, `rounded-control`, borde `field-border`, fondo `background`, foco albahaca) + `appearance-none` y un `ChevronDown` de Lucide (20 px, `strokeWidth={1.9}`, `pointer-events-none`) a la derecha.
- **MIRROR**: `src/components/Field.tsx` (useId, `Label htmlFor`, `aria-describedby`).
- **GOTCHA**: copiar las clases de `input.tsx` leyendo el fichero, no inventarlas; nada de hex.
- **VALIDATE**: test en `ProfilePage.test.tsx` (selección por etiqueta con `userEvent.selectOptions`).

### Task 8: `TargetSummary`
- **ACTION**: dos piezas en `src/components/TargetSummary.tsx`.
- **IMPLEMENT**:
  - `TargetPanel({ name, person, status, href })`: panel por persona (`rounded-inner bg-secondary p-2.5`, enlace `Link` de `react-router` a `href`, `min-h-11`, foco visible). Contenido: `PersonDot` + `ChevronRight`; si `ready`: «1.928 <small>kcal</small>» en `text-quantity tabular-nums` y debajo `text-label tabular-nums text-muted-foreground` «P 160 g · G 64 g · H 178 g»; si falta: `text-body text-muted-foreground` «Falta el perfil» / «Añade una medida».
  - `TargetBreakdown({ target, measuredOn, activityLevel, goalAdjustmentPct })`: tarjeta con las cifras grandes y un párrafo de desglose: Katch → «Masa magra 64 kg → basal 1.752 kcal × 1,375 de actividad −20 % = 1.928 kcal»; Mifflin → «Sin % de grasa: basal estimada con peso, altura y edad (1.320 kcal) …». Fecha: «Con la medida del 24 oct 2026». Si `carbsClamped`: aviso (patrón Aviso de DESIGN.md: `rounded-card bg-warning-soft text-warning-foreground`, icono `TriangleAlert` 20 px, `role="status"`) «**Los hidratos se quedan en 0 g**: la proteína y la grasa ya cubren las kcal. Baja los g/kg.».
  - Texto fijo siempre visible en `text-label text-muted-foreground`: «Es una orientación: manda la pauta de tu nutricionista.» (Principio 1 de PRODUCT.md).
- **MIRROR**: DESIGN.md «Comida (componente de firma)» para el panel por persona; Name-Beside-Color.
- **GOTCHA**: dos paneles en `grid grid-cols-2 gap-2`, nunca apilados. Etiquetas P/G/H: añadir `aria-label` / `<abbr title="proteína">` para lectores de pantalla.
- **VALIDATE**: `TargetSummary.test.tsx`: ready, missingProfile, missingMeasurement, clamped, método Mifflin.

### Task 9: Rutas
- **ACTION**: `paths.ts` → `profile: '/mas/perfil/:userId'` y `export const profilePath = (userId: string) => \`/mas/perfil/${userId}\``. `router.tsx` → dentro de `AppLayout`, `{ path: 'mas/perfil/:userId', element: <ProfilePage /> }`.
- **GOTCHA**: `BottomNav` marca «Más» activa con la ruta; comprobar que `/mas/perfil/...` mantiene «Más» activa (si usa `NavLink` con `end`, quitarlo para «Más» o ajustarlo). Leer `BottomNav.tsx` antes.
- **VALIDATE**: test de `BottomNav`/router: en `/mas/perfil/u1` «Más» tiene `aria-current="page"`.

### Task 10: `ProfilePage`
- **ACTION**: pantalla de perfil y medidas.
- **IMPLEMENT**:
  - `useParams()` → `userId`; `useAuth()` → `membership` y sesión. `canEdit = isAdmin || userId === session.user.id` (la misma regla que `private.can_edit_person`).
  - Carga en paralelo `fetchMembers`, `fetchProfiles`, `fetchMeasurements(householdId, userId)` con el patrón `ignore`. Si el `userId` no es miembro → `Navigate` a `ROUTES.more`. Error de carga → `role="alert"` «No hemos podido cargar el perfil. Vuelve a intentarlo en un momento.».
  - `PageHeader title={member.displayName} subtitle="Objetivo diario"` con un botón icono «Volver» (44 px, `aria-label="Volver a Más"`, `ArrowLeft`).
  - Secciones (`h2.text-section pt-[18px] pb-2`): objetivo (`TargetBreakdown` o estado vacío con instrucción), «Perfil», «Medidas».
  - **ProfileForm** (si `canEdit`): `Segmented` sexo («Mujer», «Hombre»); `Field type="date"` nacimiento; `Field inputMode="decimal"` altura («cm» como `hint` o `trailing`); `SelectField` actividad («Sedentario · poco movimiento», «Ligero · 1–3 días de ejercicio», «Moderado · 3–5 días», «Alto · 6–7 días»); `Segmented` objetivo («Perder grasa», «Mantener», «Ganar músculo») — al cambiar, reescribe el ajuste con `DEFAULT_GOAL_ADJUSTMENT_PCT`; `Field` ajuste %, proteína g/kg, grasa g/kg (prerrellenos con los valores por defecto si no hay perfil); botón «Guardar perfil» (`Guardando…`). Sin `canEdit`: lista de definiciones (`dl`) en solo lectura.
  - **MeasurementList**: filas `min-h-12` con fecha (`Intl.DateTimeFormat('es-ES', { day: 'numeric', month: 'short', year: 'numeric' })`, cuidado con la zona horaria: formatear desde partes de la cadena o con `timeZone: 'UTC'`), peso y % grasa en `tabular-nums`, `Badge` con el origen (Tanita / RENPHO / A mano). Con `canEdit`: la fila es un botón que abre el formulario en modo edición. Vacío: «Aún no hay medidas. Apunta la de tu última sesión.».
  - **MeasurementForm** (si `canEdit`): fecha (hoy por defecto), `Segmented` origen (Tanita / RENPHO / A mano; por defecto el de la última medida de esa persona, o `manual`), peso (obligatorio), % grasa, y un bloque plegable «Más datos» (`<details>`) con masa muscular, masa ósea, % agua, grasa visceral, kcal del aparato, cintura, cadera, notas. Botones «Guardar medida» y «Cancelar»; en edición, «Borrar» (`variant="destructive"`) que a la primera pulsación cambia a «Pulsa otra vez para borrar».
  - Tras guardar/borrar: recargar medidas (o actualizar el estado de forma inmutable) para que el objetivo se recalcule al momento.
  - Sin `canEdit`: `p.text-body.text-muted-foreground` «Solo {member.displayName} puede cambiar sus datos.».
- **MIRROR**: UI_PATTERN, SERVICE_PATTERN, `RenameSection` de `MorePage.tsx` (estado `saving`, `errorId`, `role="alert"`).
- **GOTCHA**: ficheros < 400 líneas: por eso `ProfileForm`, `MeasurementForm` y `MeasurementList` van en `src/pages/profile/`. Estado inmutable (spread, nunca `push`). Todos los campos numéricos `type="text" inputMode="decimal"` + `parseDecimal` (en Android el `type="number"` rechaza la coma).
- **VALIDATE**: `ProfilePage.test.tsx`: la pareja ve formularios en su perfil y no en el del usuario 1; el admin los ve en los dos; guardar perfil llama a `saveProfile` con números parseados; alta de medida con «82,4» → `82.4`; error 23505 muestra el mensaje; borrar exige dos toques; userId ajeno redirige.

### Task 11: Sección «Objetivo diario» en Más
- **ACTION**: en `MorePage.tsx`, antes de `CasaSection`, `<TargetsSection householdId={...} />`: carga `fetchMembers`, `fetchProfiles`, `fetchMeasurements(householdId)` (todas las del hogar), agrupa por `userId` y pinta `grid grid-cols-2 gap-2` de `TargetPanel` con `targetFor(..., new Date())`.
- **GOTCHA**: `CasaSection` ya pide `fetchMembers`; aceptable duplicar la llamada (dos personas) en vez de refactorizar el estado de Más — reduce conflictos con la fase 3. Si falla la carga, `role="alert"` «No hemos podido cargar los objetivos.».
- **VALIDATE**: `MorePage.test.tsx` actualizado (mock de `@/lib/profiles`): se ven dos paneles con nombre; uno con kcal y otro «Falta el perfil»; los tests existentes siguen pasando.

### Task 12: E2E
- **ACTION**: `e2e/profiles.spec.ts`.
- **IMPLEMENT**: crea admin + casa (copiar el helper `signUp` de `auth.spec.ts` dentro del fichero), une a la pareja, vuelve como admin: Más → panel «Usuario 1» «Falta el perfil» → perfil → rellena (Hombre, 1990-05-10, 178, Ligero, Perder grasa) → Guardar → «Añade una medida» → Nueva medida 80 kg, 20 % → aparece «1.928» (con estos datos y defaults: Katch, ligero, −20 %, 2/0,8). Entra como pareja → el perfil del usuario 1 no tiene «Guardar perfil» ni «Nueva medida»; en su propio perfil sí: rellena perfil y una medida y ve su objetivo.
- **GOTCHA**: `auth.spec.ts` no se toca (la fase 3 puede tocarlo). Si cambia `.env.local`, matar el `vite preview` del puerto 4173.
- **VALIDATE**: `npm run test:e2e` (proyectos claro y oscuro).

### Task 13: Cierre de UI
- **ACTION**: capturas a 390 px de Más y del perfil (editable y en lectura) en claro y oscuro en `.claude/PRPs/reports/shots/`; `/impeccable critique` sobre las dos pantallas; si `SelectField` o el desglose cambian el sistema visual, `/impeccable document` para `DESIGN.md`.
- **VALIDATE**: sin hex ni `rgba` en `.tsx` fuera de `components/ui` (`grep -rnE "#[0-9a-fA-F]{3,6}|rgba?\(" src --include=*.tsx | grep -v components/ui`).

---

## Testing Strategy

### Unit Tests

| Test | Input | Expected Output | Edge Case? |
|---|---|---|---|
| Katch perder grasa | 80 kg, 20 %, ligero, −20 % | 1928 kcal, P160 G64 H178 | |
| Mifflin mujer | 60 kg, 165 cm, 30 a, moderado | 2046 kcal, H284 | ✓ sin % grasa |
| Hidratos negativos | 120 kg, 3,5 g/kg, −40 % | carbsG 0, clamped | ✓ |
| `ageOn` cumpleaños | 1990-11-02 en 2026-11-01/02 | 35 / 36 | ✓ |
| `ageOn` 29-feb | 2000-02-29 en 2025-02-28 / 03-01 | 24 / 25 | ✓ |
| `targetFor` | medidas desordenadas | usa la más reciente | ✓ |
| `parseDecimal` | «80,5», «  80.5 », «», «abc» | 80.5, 80.5, null, null | ✓ |
| `validateMeasurement` | peso 15, fecha mañana | errores en español | ✓ |
| `saveMeasurement` | Supabase 23505 | «Ya hay una medida ese día…» | ✓ |
| `saveProfile` | upsert devuelve [] | «Solo puedes cambiar tus propios datos.» | ✓ permiso |
| ProfilePage viewer, perfil propio | viewer, userId = el suyo | formularios | ✓ permiso |
| ProfilePage viewer, perfil ajeno | viewer, userId = admin | solo lectura | ✓ permiso |
| ProfilePage admin, perfil ajeno | admin, userId = pareja | formularios | ✓ permiso |

### Edge Cases Checklist
- [x] Empty input (sin perfil, sin medidas, campos opcionales vacíos → `null`)
- [x] Maximum size input (rangos de los CHECK, notas de 200 caracteres)
- [x] Invalid types (texto en campos numéricos, coma decimal)
- [x] Concurrent access (unique por día; si dos personas editan la misma medida a la vez gana la última escritura, aceptable)
- [x] Network failure (`role="alert"` en carga y guardado)
- [x] Permission denied (RLS: 0 filas en update/upsert, 42501 en insert)

---

## Validation Commands

### Static Analysis
```bash
npm run typecheck
npm run lint
```
EXPECT: cero errores de tipos; oxlint sin errores nuevos.

### Unit Tests
```bash
npx vitest run src/lib/targets.test.ts src/lib/profiles.test.ts src/lib/decimal.test.ts
```
EXPECT: todo pasa.

### Full Test Suite
```bash
npm run test:coverage
```
EXPECT: sin regresiones, umbral 80 % global; `targets.ts` al 100 %.

### Database Validation
```bash
npm run db:reset
npm run db:test
npx supabase db lint
```
EXPECT: migraciones aplican, pgTAP de hogares y perfiles en verde, lint limpio.

### Build
```bash
npm run build
```

### E2E
```bash
npm run test:e2e
```

### Browser Validation
Servidor `dev` de `.claude/launch.json` (puerto 5173): Más y perfil a 390 px en claro y oscuro.

### Manual Validation
- [ ] usuario 1 introduce su perfil y la medida del 24-10-26 (Tanita N) y el objetivo le parece razonable frente a su referencia actual (**success signal del PRD**).
- [ ] La pareja introduce desde su móvil su perfil y su medida de la RENPHO, y su objetivo sale con su propio objetivo y actividad.
- [ ] Como pareja: Más muestra los dos objetivos; puede editar su perfil, no el del usuario 1.
- [ ] Una medida sin % de grasa muestra el desglose de Mifflin.
- [ ] Borrar una medida exige dos toques y el objetivo se recalcula.

---

## Acceptance Criteria
- [ ] Todas las tareas completadas
- [ ] Validaciones pasan (tipos, lint, unit, cobertura, db, build, e2e)
- [ ] `targets.ts` con 100 % de cobertura
- [ ] Cada persona edita lo suyo, el admin lo de cualquiera, nadie lo de otro hogar (pgTAP + UI)
- [ ] UI conforme a `DESIGN.md` en claro y oscuro a 390 px
- [ ] Success signal del PRD validado por usuario 1 con sus datos reales

## Completion Checklist
- [ ] Código sigue los patrones descubiertos (`Result<T>`, columnas explícitas, `ignore` en efectos)
- [ ] Errores en español, accionables
- [ ] Sin logs nuevos
- [ ] Tests con la estructura del repo
- [ ] Sin valores mágicos (factores, rangos y defaults como constantes)
- [ ] `PRD` actualizado al terminar (estado `complete` + informe)
- [ ] Sin alcance extra (ver NOT Building)

## Risks
| Risk | Likelihood | Impact | Mitigation |
|---|---|---|---|
| Conflicto con la fase 3 en `src/types/database.ts` | Alta | Bajo | Regenerar tras fusionar; nunca fusionar a mano |
| Conflicto en `router.tsx`, `paths.ts`, `MorePage.tsx` | Media | Bajo | Cambios pequeños y localizados; `TargetsSection` como componente aparte |
| Las dos fases crean `src/lib/result.ts` | Media | Bajo | Contenido mínimo idéntico; si la fase 3 lo crea distinto, unificar al fusionar |
| Objetivo «poco razonable» para usuario 1 | Media | Alto | Desglose visible; parámetros editables por perfil (ajuste %, g/kg); validar con sus datos antes de cerrar la fase |
| Fechas desplazadas un día por zona horaria | Media | Medio | Tratar `date` como cadena `YYYY-MM-DD`; formatear con `timeZone: 'UTC'`; tests |
| `type="number"` y coma decimal en Android | Alta | Medio | `inputMode="decimal"` + `parseDecimal` |
| Docker Desktop parado | Media | Bajo | Arrancarlo antes de `db:start` (ver regla global de Supabase + Docker Desktop) |

## Notes
- **Regla de permisos del producto (01-11-2026)**: la pareja puede hacer lo mismo que usuario 1 sobre sus propios datos y sobre los datos compartidos de la casa (stock, compra, plan…); solo los ajustes globales de la casa (nombre, invitación, miembros, configuración) son del admin. Esta fase aplica «sus propios datos»; las fases de datos compartidos deben escribir con `is_household_member`.
- **Paralelo con la fase 3**: las dos ramas salen de `61390ba`. Esta fase no toca `seed.sql`, ni tablas de alimentos, ni `auth.spec.ts`. `household.ts` se deja como está aunque duplique `Result`: migrarlo a `@/lib/result` es un refactor para después de fusionar ambas fases.
- `computeDailyTarget` es la API que consumirá la fase 5; mantener su firma estable y documentada.
- El campo `device_bmr_kcal` es solo referencia (el PRD descarta usar el «Kcal» de la Tanita).
- `goal_adjustment_pct` permite ajustar el déficit sin cambiar el objetivo; el formulario lo reescribe al cambiar de objetivo para que el valor por defecto sea visible.
