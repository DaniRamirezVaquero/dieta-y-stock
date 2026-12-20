# Plan: Fundaciones (auth, hogar, roles, RLS y navegación móvil)

## Summary
Primera fase del PRD: dar a la app una base segura y compartida. Se añade Supabase Auth con email y contraseña, un esquema `households` + `household_members` con rol `admin`/`viewer` protegido por RLS, alta del hogar y unión con código de invitación (RPC `security definer`), y el layout móvil con navegación inferior y rutas protegidas por sesión y por rol. Las pantallas de negocio (Hoy, Plan, Stock, Compra) quedan como marcadores vacíos que llenarán las fases 2–10. También se implanta el sistema visual de `DESIGN.md` («Táper» + «Huerta») en `src/index.css` y en los componentes base, porque todas las fases siguientes lo heredan.

## User Story
Como usuario 1 (administrador del hogar), quiero crear el hogar, invitar a mi pareja como usuaria de consulta y que cada uno entre con su cuenta, para que los dos compartamos los mismos datos sin que ella pueda modificarlos y sin que nadie de fuera pueda verlos.

## Problem → Solution
Esqueleto Vite sin auth, sin esquema ni navegación → app con login, hogar compartido de dos miembros con roles, aislamiento por hogar demostrado con tests de RLS y shell móvil navegable con el estilo «Táper» + paleta «Huerta».

## Metadata
- **Complexity**: Large
- **Source PRD**: `.claude/PRPs/prds/gestion-dieta-y-stock.prd.md`
- **PRD Phase**: 1 — Fundaciones
- **Estimated Files**: ~30 (≈ 22 nuevos, 8 modificados)

---

## UX Design

### Before
```
┌─────────────────────────────┐
│ Gestión Dieta y Stock       │
│ Plan de comidas y despensa  │
│ compartida de casa.         │
│                             │
│ (sin login, sin navegación) │
└─────────────────────────────┘
```

### After
```
 /entrar                     /bienvenida (sin hogar)      / (Hoy, con hogar)
┌──────────────────────┐   ┌──────────────────────┐   ┌──────────────────────┐
│ Dieta y Stock        │   │ Aún no tienes casa   │   │ Hoy          (Display)│
│ ╭ card 20px ───────╮ │   │ ╭ segmentado ──────╮ │   │ ╭ card 20px ───────╮ │
│ │[Email  44px    ] │ │   │ │Crear casa│Código │ │   │ │Aquí verás qué    │ │
│ │[Contraseña     ] │ │   │ ╰──────────────────╯ │   │ │toca y cuánto…    │ │
│ │[ Entrar (prim.) ]│ │   │ ╭ card ────────────╮ │   │ ╰──────────────────╯ │
│ ╰──────────────────╯ │   │ │[Nombre casa    ] │ │   │                      │
│ ¿Sin cuenta? Créala  │   │ │[Tu nombre      ] │ │   │╭ nav-bar 24px ──────╮│
└──────────────────────┘   │ │[ Crear mi casa  ]│ │   ││(Hoy) Plan Stock Compra Más│
                           │ ╰──────────────────╯ │   │╰─ sombra flotante ──╯│
                           └──────────────────────┘   └──────────────────────┘
 /mas (admin)                        /mas (viewer)
┌──────────────────────────────┐    ┌──────────────────────────────┐
│ Más                (Display) │    │ Más                          │
│ Casa del usuario 1     (Section) │    │ Casa del usuario 1               │
│ ╭ card ──────────────────╮   │    │ ╭ card ──────────────────╮   │
│ │● usuario 1 (tú)  [Administra]│ │    │ │● usuario 1     [Administra] │   │
│ │● Pareja       [Consulta]  │ │    │ │● Pareja (tú) [Consulta]  │   │
│ ╰────────────────────────╯   │    │ ╰────────────────────────╯   │
│ ╭ card ──────────────────╮   │    │ Solo usuario 1 puede cambiar    │
│ │Código para invitar     │   │    │ los datos de casa. (muted)   │
│ │ ABCD-1234 (Quantity)[⧉]│   │    │                              │
│ ╰────────────────────────╯   │    │ [ Salir (outline) ]          │
│ [Cambiar nombre] [Salir]     │    └──────────────────────────────┘
└──────────────────────────────┘
 ● = punto del color --person-1/--person-2, siempre con el nombre al lado.
 [Administra]/[Consulta] = badge neutro (surface-tint, píldora, 11,5px/650).
```

### Componentes y tokens de `DESIGN.md` que usa esta fase
| Elemento | Componente / token de DESIGN.md | Implementación |
|---|---|---|
| Título de pantalla | Typography → Display (750, 26px, 1.1) | utilidad `text-display` |
| Grupo dentro de pantalla | Section (700, 16px) | `text-section` |
| Texto | Body (400, 15px, 1.45) | `text-body` (base de `body`) |
| Rol, «(tú)», textos de la nav | Label (650, 12.5px) / nav 11px/600 | `text-label` |
| Código de invitación | Quantity (750, 21px, `tabular-nums`) | `text-quantity` |
| Tarjetas de formulario y de miembros | `card` (surface, 20px, 14px de relleno, sombra recipiente, sin borde en claro) | `Card` de shadcn ajustado |
| Botón «Entrar», «Crear mi casa», «Unirme» | `button-primary` (albahaca, 16px, 44px, 650/14px) | `Button` variante `default` |
| «Salir», «Cambiar nombre» | botón `outline` (surface + borde `line`) | `Button` variante `outline` |
| Copiar código | Icon button 44×44, `aria-label` | `Button size="icon"` |
| Crear casa / Tengo un código | `segmented` (carril surface-tint 16px, segmento elegido surface + sombra «elegido», `aria-pressed`) | `Segmented` nuevo |
| Rol del miembro | `badge` neutro | `Badge` nuevo |
| Error de formulario | `destructive` con texto | `<p role="alert">` en `text-destructive` |
| Barra inferior | `nav-bar` (surface, 24px, 6px, separada 10px, sombra flotante) + `nav-item-active` (píldora surface-tint 52×28) | `BottomNav` |
| Persona | `--person-1` / `--person-2` + nombre (Name-Beside-Color Rule) | `PersonDot` |

Reglas que aplican: Calabaza Rule (esta fase no tiene avisos, así que no usa calabaza), Name-Beside-Color, Contrast Floor (≥ 4,5:1 en claro y oscuro), No-Eyebrow (nada encima de los títulos), Tabular Quantity, zonas táctiles ≥ 44 px, iconos Lucide de 20px con trazo de 1,9, sin degradados, sin cristal y sin bordes laterales de color.

### Interaction Changes
| Touchpoint | Before | After | Notes |
|---|---|---|---|
| Abrir la app sin sesión | Página estática | Redirige a `/entrar` | Tras entrar, vuelve a la ruta pedida |
| Primera vez tras registrarse | — | `/bienvenida`: crear casa o unirse con código | Quien crea es `admin`; quien se une es `viewer` |
| Navegación | — | Barra inferior flotante (estilo Táper): Hoy · Plan · Stock · Compra · Más | `aria-current="page"` en la activa, objetivos táctiles ≥ 44 px |
| Ruta solo admin con rol viewer | — | Redirige a `/mas` | En el servidor lo impide RLS, la UI solo oculta |
| Cerrar sesión | — | Botón «Salir» en `/mas` | `supabase.auth.signOut()` → `/entrar` |
| Tema | — | Sigue el claro/oscuro del sistema en vivo | Clase `.dark` en `<html>` |

---

## Mandatory Reading

| Priority | File | Lines | Why |
|---|---|---|---|
| P0 | `src/lib/supabase.ts` | 1-12 | Cliente único; el error de env es el patrón de errores a imitar |
| P0 | `src/lib/supabase.test.ts` | 1-35 | Patrón de tests con `vi.stubEnv` + `vi.resetModules` + import dinámico |
| P0 | `.claude/PRPs/prds/gestion-dieta-y-stock.prd.md` | 105-125, 148-176, 207-210 | Capacidades, arquitectura y alcance de la fase 1 |
| P0 | `DESIGN.md` | all (frontmatter 1-128, mapeo shadcn 170-185, componentes 240-273, Do's/Don'ts 275-291) | **Fuente de verdad visual**: tokens, tipografía, radios, sombras, nav, botones, reglas con nombre |
| P0 | `PRODUCT.md` | all | Voz (tuteo breve, botones que nombran la acción), color por persona, WCAG 2.2 AA |
| P0 | `CLAUDE.md` | sección «Diseño» | Solo tokens semánticos, nunca hex en componentes; `.dark` según el sistema; Figtree; ≥ 44 px; comprobación a 390 px y `/impeccable critique` |
| P1 | `.impeccable/design.json` | all | Anexo legible por máquina (sombras, motion `cubic-bezier(.2,.8,.2,1)` y `scale(.97)`, breakpoints 360/560) |
| P2 | `.claude/PRPs/design/propuestas-estilo.html` | 250-265, 365-371 | Referencia visual del Táper; si discrepa de DESIGN.md, manda DESIGN.md |
| P1 | `src/index.css` | 1-130 | Variables shadcn a sustituir por los tokens Huerta |
| P1 | `src/components/ui/button.tsx` | 1-66 | Estilo de componentes shadcn (comillas dobles, `cn`, `data-slot`) |
| P1 | `vitest.config.ts` | 1-19 | Exclusiones de cobertura y umbral del 80 % |
| P2 | `playwright.config.ts`, `e2e/home.spec.ts` | all | E2E en Pixel 7 contra `vite preview` |

## External Documentation

| Topic | Source | Key Takeaway |
|---|---|---|
| RLS rendimiento | supabase.com/docs/guides/database/postgres/row-level-security | Envolver `auth.uid()` y funciones como `(select auth.uid())` (initPlan, ~95 % más rápido); indexar columnas de las políticas; `to authenticated` en cada política |
| Funciones `security definer` | mismo + guía RBAC | Ponerlas en un esquema `private` no expuesto por la API; `set search_path = ''`; evitan la recursión de políticas en `household_members` |
| Testing de RLS | supabase.com/docs/guides/local-development/testing/overview | `supabase test db` ejecuta pgTAP desde `supabase/tests/*.sql`; simular usuario con `set local role authenticated` + `set local request.jwt.claims` |
| Supabase Auth JS | supabase.com/docs/reference/javascript/auth-signinwithpassword | `signUp`, `signInWithPassword`, `signOut`, `onAuthStateChange` (devuelve `{ data: { subscription } }`, llamar `subscription.unsubscribe()`) |
| React Router 7 | reactrouter.com (modo data) | Paquete `react-router` (ya no `react-router-dom`); `createBrowserRouter` + `RouterProvider` desde `react-router`; `Navigate`, `Outlet`, `NavLink`, `useLocation` |
| Vercel SPA | vercel.com/docs/project-configuration | `vercel.json` con `rewrites: [{ source: "/(.*)", destination: "/index.html" }]` para que las rutas profundas no den 404 |

```
KEY_INSIGHT: La política de household_members no puede consultar household_members directamente (recursión infinita).
APPLIES_TO: Task 2 (migración RLS)
GOTCHA: usar private.is_household_member(hid) / private.household_role(hid) security definer y llamarlas envueltas en (select ...).

KEY_INSIGHT: El plan gratuito de Supabase permite 2 proyectos activos; el usuario ya tiene 2 activos (gestor-clases, control-alquileres).
APPLIES_TO: Task 1 (proyecto remoto)
GOTCHA: crear el proyecto remoto exige pausar uno o usar otra organización. El desarrollo y los tests de RLS se hacen en local con Supabase CLI + Docker (Docker 29 está instalado), así que esto no bloquea la implementación, solo el despliegue.

KEY_INSIGHT: Supabase CLI no está instalado globalmente y `npx` sin permiso falla (allow-scripts global).
APPLIES_TO: Task 1
GOTCHA: instalarlo como devDependency (`npm i -D supabase`) y usar `npx supabase ...`; si el postinstall lo bloquea allow-scripts, ejecutar `node node_modules/supabase/scripts/postinstall.js` o instalar con scoop (`scoop install supabase`, scoop está en el PATH).
```

---

## Patterns to Mirror

### NAMING_CONVENTION
```ts
// SOURCE: src/lib/supabase.ts:1-12 y src/lib/utils.ts:1-6
// Módulos en camelCase dentro de src/lib, exports con nombre, comillas simples, sin punto y coma.
export const supabase = createClient(supabaseUrl, supabaseAnonKey)
export function cn(...inputs: ClassValue[]) { ... }
```
Componentes de la app: PascalCase, un componente por archivo, export con nombre (excepto `App`, que es `export default` y se mantiene). Los componentes `src/components/ui/*` generados por shadcn conservan su estilo (comillas dobles) y no se reformatean.

### ERROR_HANDLING
```ts
// SOURCE: src/lib/supabase.ts:6-10
if (!supabaseUrl || !supabaseAnonKey) {
  throw new Error(
    'Faltan VITE_SUPABASE_URL o VITE_SUPABASE_ANON_KEY. Copia .env.example a .env.local y rellénalas.',
  )
}
```
Mensajes en español, que dicen qué pasó y cómo arreglarlo. Para la UI: las funciones de `src/lib/*` devuelven el `error` de Supabase y los componentes lo traducen con `authErrorMessage(error)` (Task 4) a un texto de usuario; nunca se muestra el mensaje crudo en inglés.

### LOGGING_PATTERN
No hay logging en el código existente y las reglas prohíben `console.log`. No se añade logging; los errores se muestran en la UI (`role="alert"`).

### REPOSITORY_PATTERN
```ts
// SOURCE: patrón nuevo, mínimo (no hay acceso a datos aún). Cada dominio tiene su módulo en src/lib
// que envuelve al cliente único y devuelve { data, error } tipados:
import { supabase } from '@/lib/supabase'
export async function fetchMyMembership() {
  return supabase.from('household_members').select('household_id, role, display_name, households(name)').maybeSingle()
}
```

### SERVICE_PATTERN
Las mutaciones con reglas de negocio van en RPC de Postgres (`create_household`, `join_household`) para que el servidor sea quien decide el rol; el cliente solo llama `supabase.rpc(...)`.

### TEST_STRUCTURE
```ts
// SOURCE: src/lib/supabase.test.ts:1-35 y src/App.test.tsx:1-11
import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
describe('App', () => {
  it('muestra el título de la aplicación', () => {
    render(<App />)
    expect(screen.getByRole('heading', { name: 'Gestión Dieta y Stock' })).toBeInTheDocument()
  })
})
```
Descripciones en español, consultas por rol accesible, AAA. Para aislar Supabase: `vi.mock('@/lib/supabase', () => ({ supabase: { auth: {...}, from: vi.fn(), rpc: vi.fn() } }))`. Env de Vitest: `happy-dom` (no jsdom).

---

## Files to Change

| File | Action | Justification |
|---|---|---|
| `package.json` / `package-lock.json` | UPDATE | `react-router`, `@fontsource-variable/figtree`; dev: `supabase`; scripts `db:start`, `db:reset`, `db:test`, `db:types` |
| `supabase/config.toml` | CREATE | `npx supabase init`; `site_url` = `http://localhost:5173`, `enable_confirmations = false` en local |
| `supabase/migrations/<ts>_households.sql` | CREATE | Tablas, enum de rol, índices, helpers `private`, RLS, RPC |
| `supabase/tests/households_rls.test.sql` | CREATE | pgTAP: aislamiento entre hogares y permisos por rol |
| `supabase/seed.sql` | CREATE | Vacío con comentario (el seed real llega en fase 3) |
| `src/types/database.ts` | CREATE | Generado con `supabase gen types typescript --local` |
| `src/lib/supabase.ts` | UPDATE | `createClient<Database>(...)` |
| `src/lib/household.ts` (+ `.test.ts`) | CREATE | `fetchMyMembership`, `fetchMembers`, `createHousehold`, `joinHousehold`, `renameHousehold` |
| `src/lib/authErrors.ts` (+ `.test.ts`) | CREATE | Traduce errores de Auth/RPC a español |
| `src/auth/AuthProvider.tsx` (+ `.test.tsx`) | CREATE | Contexto de sesión y membresía (`useAuth`) |
| `src/auth/RequireAuth.tsx`, `RequireHousehold.tsx`, `RequireAdmin.tsx` (+ tests) | CREATE | Guardas de ruta |
| `src/routes/router.tsx` | CREATE | Árbol de rutas |
| `src/layouts/AppLayout.tsx` (+ test) | CREATE | Shell móvil con `<Outlet/>` y `BottomNav` |
| `src/components/BottomNav.tsx` (+ test) | CREATE | Navegación inferior Táper |
| `src/pages/SignInPage.tsx`, `SignUpPage.tsx`, `WelcomePage.tsx`, `MorePage.tsx`, `PlaceholderPage.tsx` (+ tests) | CREATE | Pantallas de la fase (`MorePage` contiene la sección «Casa») |
| `src/components/ui/input.tsx`, `label.tsx`, `card.tsx`, `badge.tsx` | CREATE | `node node_modules/shadcn/dist/index.js add input label card badge`; ajustar a DESIGN.md |
| `src/components/ui/button.tsx` | UPDATE | Tamaños y radios de DESIGN.md (44 px, 16 px, `scale(.97)` al pulsar) |
| `src/components/Segmented.tsx`, `PersonDot.tsx`, `PageHeader.tsx` (+ tests) | CREATE | Segmentado, punto de persona con nombre y cabecera Display + subtítulo |
| `src/lib/theme.ts` (+ test) | CREATE | Aplica `.dark` en `<html>` según `prefers-color-scheme` y escucha cambios |
| `src/main.tsx` | UPDATE | Llama a `applySystemTheme()` antes de renderizar |
| `src/App.tsx`, `src/App.test.tsx` | UPDATE | `AuthProvider` + `RouterProvider` |
| `src/index.css` | UPDATE | Tokens de DESIGN.md (claro/oscuro), `--warning*`, `--person-1/2`, radios, sombras, utilidades tipográficas, Figtree |
| `index.html` | UPDATE | `<meta name="theme-color">` claro/oscuro (`#F3F5EF` / `#0F1411`) con `media` |
| `vite.config.ts` | UPDATE | `theme_color` `#2F6B4F`, `background_color` `#F3F5EF` |
| `e2e/home.spec.ts` → `e2e/auth.spec.ts` | UPDATE | Flujo login → hogar → navegación (contra Supabase local) |
| `vercel.json` | CREATE | Rewrite SPA |
| `.env.example`, `CLAUDE.md` | UPDATE | Instrucciones de Supabase local y nuevos scripts |

## NOT Building

- Perfiles, medidas, objetivos (fase 2) — la tabla de perfiles nutricionales no se crea aquí; `household_members.display_name` y `color` son solo para mostrar a la persona.
- Gestión de la cuenta de la pareja por usuario 1 (crear datos en su nombre) — llega con los perfiles de la fase 2.
- Invitar por email, OAuth, magic links, recuperar contraseña por email (se puede usar el dashboard de Supabase si hace falta).
- Más de un hogar por usuario, expulsar miembros desde la UI, cambiar roles desde la UI, transferir la administración.
- Contenido real de Hoy/Plan/Stock/Compra (son marcadores).
- Modo offline, notificaciones, Capacitor.
- Crear el proyecto remoto de Supabase o desplegar en Vercel — solo se deja preparado (ver Risks).

---

## Step-by-Step Tasks

### Task 1: Supabase local y dependencias
- **ACTION**: Preparar el entorno de base de datos local y las dependencias nuevas.
- **IMPLEMENT**:
  1. `npm i react-router @fontsource-variable/figtree` y `npm i -D supabase`.
  2. `npx supabase init` (crea `supabase/config.toml`). En `[auth]`: `site_url = "http://localhost:5173"`, `additional_redirect_urls = ["http://localhost:4173"]`; en `[auth.email]`: `enable_confirmations = false` (solo local).
  3. Scripts en `package.json`:
     ```json
     "db:start": "supabase start",
     "db:stop": "supabase stop",
     "db:reset": "supabase db reset",
     "db:test": "supabase test db",
     "db:types": "supabase gen types typescript --local > src/types/database.ts"
     ```
  4. `npm run db:start` y copiar la API URL y la anon key que imprime a `.env.local` (`VITE_SUPABASE_URL=http://127.0.0.1:54321`).
- **MIRROR**: CLAUDE.md «Comandos» (un comentario por línea).
- **IMPORTS**: —
- **GOTCHA**: Docker Desktop debe estar arrancado. El postinstall de `supabase` descarga el binario; si `allow-scripts` lo bloquea, usar `scoop install supabase` y scripts sin `npx`. `supabase/.temp` y `.branches` ya los ignora el `.gitignore` que genera `init`.
- **VALIDATE**: `npx supabase status` muestra API URL, DB URL y anon key.

### Task 2: Migración del hogar con RLS
- **ACTION**: `npx supabase migration new households` y escribir el SQL.
- **IMPLEMENT**:
  ```sql
  create type public.household_role as enum ('admin', 'viewer');

  create table public.households (
    id uuid primary key default gen_random_uuid(),
    name text not null check (char_length(name) between 1 and 60),
    invite_code text not null unique default upper(substr(md5(gen_random_uuid()::text), 1, 8)),
    created_by uuid not null default auth.uid() references auth.users (id),
    created_at timestamptz not null default now()
  );

  create table public.household_members (
    household_id uuid not null references public.households (id) on delete cascade,
    user_id uuid not null references auth.users (id) on delete cascade,
    role public.household_role not null,
    display_name text not null check (char_length(display_name) between 1 and 40),
    color text not null default 'p1' check (color in ('p1', 'p2')),
    joined_at timestamptz not null default now(),
    primary key (household_id, user_id),
    unique (user_id) -- un hogar por usuario en el MVP
  );
  create index household_members_user_id_idx on public.household_members (user_id);

  create schema if not exists private;

  create function private.is_household_member(hid uuid) returns boolean
  language sql stable security definer set search_path = '' as $$
    select exists (select 1 from public.household_members m
                   where m.household_id = hid and m.user_id = (select auth.uid()));
  $$;

  create function private.is_household_admin(hid uuid) returns boolean
  language sql stable security definer set search_path = '' as $$
    select exists (select 1 from public.household_members m
                   where m.household_id = hid and m.user_id = (select auth.uid()) and m.role = 'admin');
  $$;

  alter table public.households enable row level security;
  alter table public.household_members enable row level security;

  create policy "Miembros ven su hogar" on public.households for select to authenticated
    using ((select private.is_household_member(id)));
  create policy "Admin edita su hogar" on public.households for update to authenticated
    using ((select private.is_household_admin(id))) with check ((select private.is_household_admin(id)));

  create policy "Miembros ven a los miembros de su hogar" on public.household_members for select to authenticated
    using ((select private.is_household_member(household_id)));
  create policy "Admin edita miembros" on public.household_members for update to authenticated
    using ((select private.is_household_admin(household_id))) with check ((select private.is_household_admin(household_id)));
  create policy "Admin quita miembros" on public.household_members for delete to authenticated
    using ((select private.is_household_admin(household_id)) and user_id <> (select auth.uid()));
  -- Sin políticas INSERT: las altas solo entran por las RPC de abajo. Sin DELETE en households.

  create function public.create_household(household_name text, member_name text)
  returns uuid language plpgsql security definer set search_path = '' as $$
  declare new_id uuid;
  begin
    if (select auth.uid()) is null then raise exception 'not_authenticated'; end if;
    if exists (select 1 from public.household_members where user_id = (select auth.uid())) then
      raise exception 'already_member';
    end if;
    insert into public.households (name, created_by) values (trim(household_name), (select auth.uid()))
      returning id into new_id;
    insert into public.household_members (household_id, user_id, role, display_name, color)
      values (new_id, (select auth.uid()), 'admin', trim(member_name), 'p1');
    return new_id;
  end; $$;

  create function public.join_household(code text, member_name text)
  returns uuid language plpgsql security definer set search_path = '' as $$
  declare hid uuid;
  begin
    if (select auth.uid()) is null then raise exception 'not_authenticated'; end if;
    if exists (select 1 from public.household_members where user_id = (select auth.uid())) then
      raise exception 'already_member';
    end if;
    select id into hid from public.households where invite_code = upper(replace(trim(code), '-', ''));
    if hid is null then raise exception 'invalid_code'; end if;
    if (select count(*) from public.household_members where household_id = hid) >= 2 then
      raise exception 'household_full';
    end if;
    insert into public.household_members (household_id, user_id, role, display_name, color)
      values (hid, (select auth.uid()), 'viewer', trim(member_name), 'p2');
    return hid;
  end; $$;

  revoke all on schema private from public, anon;
  grant usage on schema private to authenticated;
  revoke execute on all functions in schema private from public, anon;
  grant execute on all functions in schema private to authenticated;
  revoke execute on function public.create_household(text, text), public.join_household(text, text) from public, anon;
  grant execute on function public.create_household(text, text), public.join_household(text, text) to authenticated;
  -- Los viewers no deben leer el código de invitación:
  revoke select (invite_code) on public.households from authenticated;
  create function public.get_invite_code(hid uuid) returns text
  language sql stable security definer set search_path = '' as $$
    select h.invite_code from public.households h where h.id = hid and (select private.is_household_admin(hid));
  $$;
  revoke execute on function public.get_invite_code(uuid) from public, anon;
  grant execute on function public.get_invite_code(uuid) to authenticated;
  ```
- **MIRROR**: Convenciones del PRD: «RLS por hogar en todas las tablas». **Plantilla para las fases siguientes**: cada tabla de dominio llevará `household_id uuid not null references households on delete cascade`, índice sobre `household_id`, SELECT para `is_household_member` y INSERT/UPDATE/DELETE para `is_household_admin`.
- **IMPORTS**: —
- **GOTCHA**:
  - `revoke select (invite_code)` a nivel de columna solo funciona si antes se revoca el `select` de tabla y se concede por columnas: hacer `revoke select on public.households from authenticated; grant select (id, name, created_by, created_at) on public.households to authenticated;`. Con ello `select('*')` falla en el cliente → seleccionar siempre columnas explícitas.
  - Las funciones `private.*` necesitan `grant usage on schema private` a `authenticated` para usarse dentro de las políticas.
  - Nombres de las excepciones en inglés (`invalid_code`…) para mapearlos en el cliente (Task 4).
- **VALIDATE**: `npm run db:reset` sin errores; `npx supabase db lint` sin avisos de seguridad.

### Task 3: Pruebas pgTAP de RLS
- **ACTION**: Crear `supabase/tests/households_rls.test.sql`.
- **IMPLEMENT**:
  ```sql
  begin;
  select plan(12);

  -- Usuarios de prueba
  insert into auth.users (id, email) values
    ('11111111-1111-1111-1111-111111111111', 'admin@test.local'),
    ('22222222-2222-2222-2222-222222222222', 'viewer@test.local'),
    ('33333333-3333-3333-3333-333333333333', 'intruso@test.local');

  create function pg_temp.login(uid uuid) returns void language sql as $$
    select set_config('role', 'authenticated', true),
           set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true);
  $$;

  select pg_temp.login('11111111-1111-1111-1111-111111111111');
  select lives_ok($$ select public.create_household('Casa A', 'usuario 1') $$, 'admin crea su hogar');
  select throws_ok($$ select public.create_household('Otra', 'usuario 1') $$, 'already_member');
  -- capturar código como admin
  select set_config('test.code', (select public.get_invite_code(id) from public.households limit 1), true);

  select pg_temp.login('22222222-2222-2222-2222-222222222222');
  select lives_ok(format($$ select public.join_household(%L, 'Pareja') $$, current_setting('test.code')), 'viewer se une con código');
  select is((select role::text from public.household_members where user_id = auth.uid()), 'viewer');
  select is((select count(*)::int from public.household_members), 2, 'viewer ve a los dos miembros');
  select is_empty($$ update public.households set name = 'Hackeada' returning id $$, 'viewer no edita el hogar');
  select is(public.get_invite_code((select id from public.households limit 1)), null, 'viewer no ve el código');

  select pg_temp.login('33333333-3333-3333-3333-333333333333');
  select is_empty($$ select id from public.households $$, 'intruso no ve hogares ajenos');
  select is_empty($$ select user_id from public.household_members $$, 'intruso no ve miembros ajenos');
  select throws_ok($$ select public.join_household('NOEXISTE', 'X') $$, 'invalid_code');
  select throws_ok(format($$ select public.join_household(%L, 'X') $$, current_setting('test.code')), 'household_full');
  select throws_ok($$ insert into public.household_members (household_id, user_id, role, display_name)
                      select id, auth.uid(), 'admin', 'X' from public.households $$, '42501', null, 'nadie inserta miembros directamente');

  select * from finish();
  rollback;
  ```
- **MIRROR**: Docs de testing de Supabase (pgTAP en transacción con `rollback`).
- **IMPORTS**: `create extension if not exists pgtap with schema extensions;` al principio si `supabase test db` no la habilita sola.
- **GOTCHA**: `set_config('role', …)` cambia de rol dentro de la transacción; tras `pg_temp.login` del intruso, `current_setting('test.code')` sigue disponible porque es variable de sesión. Si `auth.users` exige más columnas en esta versión, añadir `instance_id`, `aud`, `role` como hace `supabase/seed` por defecto. Ajustar `plan(n)` al número real de aserciones.
- **VALIDATE**: `npm run db:test` → `All tests successful`.

### Task 4: Tipos y capa de datos del hogar
- **ACTION**: `npm run db:types`; tipar el cliente; crear `src/lib/household.ts` y `src/lib/authErrors.ts`.
- **IMPLEMENT**:
  - `src/lib/supabase.ts`: `import type { Database } from '@/types/database'` y `createClient<Database>(supabaseUrl, supabaseAnonKey)`.
  - `src/lib/household.ts`:
    ```ts
    import { supabase } from '@/lib/supabase'
    import type { Database } from '@/types/database'

    export type HouseholdRole = Database['public']['Enums']['household_role']
    export type Membership = { householdId: string; householdName: string; role: HouseholdRole; displayName: string }

    export async function fetchMyMembership(userId: string): Promise<{ data: Membership | null; error: Error | null }>
    // from('household_members').select('household_id, role, display_name, households(name)').eq('user_id', userId).maybeSingle() → mapear a Membership (objeto nuevo, sin mutar)
    export async function fetchMembers(householdId: string)          // select('user_id, role, display_name, color')
    export async function createHousehold(householdName: string, memberName: string) // rpc('create_household', { household_name, member_name })
    export async function joinHousehold(code: string, memberName: string)            // rpc('join_household', { code, member_name })
    export async function fetchInviteCode(householdId: string)       // rpc('get_invite_code', { hid })
    export async function renameHousehold(householdId: string, name: string) // update({ name }).eq('id', householdId).select('id')
    export function formatInviteCode(code: string): string           // 'ABCD1234' → 'ABCD-1234'
    ```
    Validar entradas antes de llamar (nombre recortado 1–60 / 1–40, código 8 caracteres alfanuméricos tras quitar guiones) y devolver `{ data: null, error: new Error('…') }` con mensaje en español si fallan.
  - `src/lib/authErrors.ts`: `export function authErrorMessage(error: { message?: string; code?: string } | null): string` con mapa:
    | Entrada | Texto |
    |---|---|
    | `invalid_credentials` / "Invalid login credentials" | «El email o la contraseña no coinciden.» |
    | `user_already_exists` | «Ya hay una cuenta con ese email. Entra con tu contraseña.» |
    | `weak_password` | «La contraseña necesita al menos 6 caracteres.» |
    | `invalid_code` | «Ese código no existe. Revísalo con quien administra la casa.» |
    | `household_full` | «Esta casa ya tiene dos personas.» |
    | `already_member` | «Ya perteneces a una casa.» |
    | otro | «Algo ha fallado. Inténtalo de nuevo en un momento.» |
- **MIRROR**: ERROR_HANDLING, REPOSITORY_PATTERN.
- **IMPORTS**: `@/lib/supabase`, `@/types/database`.
- **GOTCHA**: `renameHousehold` de un viewer no lanza error: RLS devuelve 0 filas. Comprobar `data.length === 0` y devolver error «Solo quien administra la casa puede cambiar esto.». Las excepciones de RPC llegan en `error.message` (texto de la excepción), no en `code`.
- **VALIDATE**: Tests unitarios con `supabase` mockeado: cada función llama a la tabla/RPC correcta, mapea datos, valida entradas, maneja `error` y el caso 0 filas.

### Task 5: Sistema visual de DESIGN.md en `src/index.css` y componentes base
- **ACTION**: Sustituir los tokens neutros de shadcn por los de `DESIGN.md`, aplicar el tema del sistema y ajustar los componentes shadcn base.
- **IMPLEMENT**:
  - **Fuente**: `npm i @fontsource-variable/figtree` (Task 1), cambiar `@import "@fontsource-variable/geist"` por `@import "@fontsource-variable/figtree"`, `--font-sans: 'Figtree Variable', system-ui, sans-serif;` y desinstalar `@fontsource-variable/geist`.
  - **`:root` (claro)**, exactamente según la tabla «Mapeo a shadcn» de `DESIGN.md:170-185`:
    ```css
    --background:#F3F5EF; --foreground:#17211B;
    --card:#FFFFFF; --card-foreground:#17211B; --popover:#FFFFFF; --popover-foreground:#17211B;
    --primary:#2F6B4F; --primary-foreground:#FFFFFF;
    --secondary:#E6ECE2; --secondary-foreground:#17211B;
    --muted:#E6ECE2; --muted-foreground:#4C5A50;
    --accent:#E6ECE2; --accent-foreground:#17211B;
    --destructive:#B42318; --destructive-foreground:#FFFFFF;
    --border:#D3DBCF; --input:#D3DBCF; --ring:#2F6B4F;
    --warning:#A9560F; --warning-soft:#FBEBD9; --warning-foreground:#7A3D08;
    --person-1:#2F6B4F; --person-2:#8A3F6B;
    ```
  - **`.dark`**: `--background:#0F1411; --foreground:#E8EEE9; --card/--popover:#18201B; --card-foreground/--popover-foreground:#E8EEE9; --primary:#7CC79C; --primary-foreground:#0B1A12; --secondary/--muted/--accent:#222C26; --secondary-foreground/--accent-foreground:#E8EEE9; --muted-foreground:#A3B2A8; --destructive:#FF8A7A; --destructive-foreground:#2A0B07; --border/--input:#2E3A33; --ring:#7CC79C; --warning:#F2A65A; --warning-soft:#3A2A18; --warning-foreground:#F7C189; --person-1:#7CC79C; --person-2:#E39BC6;`.
  - Quitar las variables `--chart-*` y `--sidebar-*` que no se usan (y sus `--color-*` en `@theme inline`), o dejarlas con valores Huerta si algún componente shadcn las referencia.
  - **`@theme inline`**: añadir `--color-warning`, `--color-warning-soft`, `--color-warning-foreground`, `--color-destructive-foreground`, `--color-person-1`, `--color-person-2`. Radios con nombre de DESIGN.md: `--radius-check:7px; --radius-inner:14px; --radius-control:16px; --radius-card:20px; --radius-sheet:24px;` (clases `rounded-card`, `rounded-control`…). Fijar `--radius:1rem` para que `rounded-lg` de shadcn = 16 px (control). Sombras: `--shadow-recipiente`, `--shadow-ahora`, `--shadow-flotante`, `--shadow-elegido` con los valores de `DESIGN.md:227-231`. Motion: `--ease-standard: cubic-bezier(.2,.8,.2,1)`.
  - **Utilidades tipográficas** (`@utility`): `text-display` (26px/1.1, 750, -0.02em), `text-title` (19px/1.2, 700, -0.01em), `text-section` (16px/1.3, 700), `text-body` (15px/1.45, 400), `text-label` (12.5px/1.3, 650), `text-quantity` (21px/1.1, 750, -0.02em, `font-variant-numeric: tabular-nums`). `body` usa `text-body`.
  - **Tema** (`src/lib/theme.ts`): `export function applySystemTheme(win = window): () => void` lee `win.matchMedia('(prefers-color-scheme: dark)')`, hace `document.documentElement.classList.toggle('dark', mq.matches)`, escucha `change` y devuelve la función de limpieza. Se llama en `main.tsx` antes de `createRoot`. Se mantiene `@custom-variant dark (&:is(.dark *));`. En `index.html`, `<meta name="theme-color" content="#F3F5EF" media="(prefers-color-scheme: light)">` y otra con `#0F1411` para oscuro.
  - **Componentes shadcn base**:
    - `button.tsx`: `default`/`lg` → `h-11 min-h-11 rounded-control px-4 text-sm font-[650]`; `icon` → `size-11`; `active:scale-[.97]` en lugar de `active:translate-y-px`; `transition-[transform,background-color] duration-200 ease-standard`; foco `focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring` (sustituye el `ring-3`). Las tallas `xs`/`sm` se quedan, pero no se usan en zonas táctiles.
    - `input.tsx`: `h-11 rounded-control border-input bg-card` con el mismo foco.
    - `card.tsx`: `rounded-card bg-card p-3.5 shadow-recipiente border-0 dark:border dark:border-border`; quitar los bordes y anillos por defecto.
    - `badge.tsx`: variante `default` → `rounded-full bg-secondary text-secondary-foreground px-2 py-0.5 text-[11.5px] font-[650]`; variante `warning` → `bg-warning-soft text-warning-foreground` (no se usa en esta fase, pero deja lista la Calabaza Rule).
  - **Nuevos**: `Segmented` (`role="group"`, botones con `aria-pressed`, carril `bg-secondary rounded-control p-1`, elegido `bg-card shadow-elegido`), `PersonDot` (`<span className="size-2.5 rounded-full bg-person-1|2" aria-hidden />` + nombre en `text-label` coloreado; la prop `name` es obligatoria) y `PageHeader` (`<h1 className="text-display">` + subtítulo opcional en `text-muted-foreground` debajo, acción de icono de 44 px opcional a la derecha; nada encima del título).
  - `vite.config.ts`: `theme_color: '#2F6B4F'`, `background_color: '#F3F5EF'`.
- **MIRROR**: `DESIGN.md` (mapeo y componentes), `CLAUDE.md` «Diseño», estructura actual de `index.css`.
- **GOTCHA**:
  - **Ningún hex ni `rgba` suelto en componentes**: solo clases de tokens (`bg-primary`, `text-person-2`, `shadow-flotante`…). Los hex viven únicamente en `index.css`.
  - El modo oscuro va **por la clase `.dark`** (CLAUDE.md), no por `@media` en el CSS.
  - `font-[650]` funciona con la fuente variable; comprobar que Figtree Variable cubre 400–750.
  - Contrast Floor: los pares de DESIGN.md ya están medidos; no inventar colores.
- **VALIDATE**: `npm run build` sin errores; test de `applySystemTheme` (añade y quita `.dark` al cambiar el `matchMedia` simulado); `grep -rnE "#[0-9A-Fa-f]{3,8}|rgba?\(" src --include=*.tsx` sin resultados.

### Task 6: AuthProvider y guardas de ruta
- **ACTION**: Crear `src/auth/AuthProvider.tsx` con contexto y las tres guardas.
- **IMPLEMENT**:
  ```tsx
  type AuthState =
    | { status: 'loading' }
    | { status: 'signedOut' }
    | { status: 'signedIn'; session: Session; membership: Membership | null }
  type AuthContextValue = AuthState & { refreshMembership: () => Promise<void>; signOut: () => Promise<void> }
  ```
  - Al montar: `supabase.auth.getSession()`; suscribirse a `onAuthStateChange` y `unsubscribe` en el cleanup. Al tener sesión, `fetchMyMembership(session.user.id)`. Estado inmutable (`setState` con objetos nuevos).
  - `useAuth()` lanza `Error('useAuth debe usarse dentro de AuthProvider')` si no hay contexto.
  - `RequireAuth`: `loading` → `<FullScreenSpinner/>` con `aria-busy` y texto «Cargando…»; `signedOut` → `<Navigate to="/entrar" replace state={{ from: location }} />`; si no, `<Outlet/>`.
  - `RequireHousehold`: sin `membership` → `<Navigate to="/bienvenida" replace />`.
  - `RequireAdmin`: `membership.role !== 'admin'` → `<Navigate to="/mas" replace />`.
  - `FullScreenSpinner`: `Loader2` de Lucide con `animate-spin` + «Cargando…» en `text-muted-foreground`, centrado, `motion-reduce:animate-none`.
- **MIRROR**: TEST_STRUCTURE (mock del cliente).
- **IMPORTS**: `type Session` de `@supabase/supabase-js`; `Navigate, Outlet, useLocation` de `react-router`.
- **GOTCHA**: No llamar a otras funciones de Supabase con `await` dentro del callback de `onAuthStateChange` (puede bloquear el cliente); lanzar `fetchMyMembership` fuera, p. ej. en un `useEffect` que dependa de `session?.user.id`. Con `StrictMode` el efecto corre dos veces: el cleanup debe cancelar la suscripción y descartar resultados obsoletos (flag `ignore`). `react/only-export-components` avisará si `useAuth` vive en el mismo archivo que el provider: ponerlo en `src/auth/useAuth.ts` con el contexto en `src/auth/authContext.ts`.
- **VALIDATE**: Tests de las guardas con `createMemoryRouter` en los tres estados y roles.

### Task 7: Router, layout y navegación inferior
- **ACTION**: Crear `src/routes/router.tsx`, `src/layouts/AppLayout.tsx`, `src/components/BottomNav.tsx`, `src/pages/PlaceholderPage.tsx`; actualizar `App.tsx`.
- **IMPLEMENT**:
  ```tsx
  export const routes: RouteObject[] = [
    { path: '/entrar', element: <SignInPage /> },
    { path: '/crear-cuenta', element: <SignUpPage /> },
    { element: <RequireAuth />, children: [
      { path: '/bienvenida', element: <WelcomePage /> },
      { element: <RequireHousehold />, children: [
        { element: <AppLayout />, children: [
          { index: true, element: <PlaceholderPage title="Hoy" description="Aquí verás qué toca en cada comida y cuánto le toca a cada uno." /> },
          { path: 'plan', element: <PlaceholderPage title="Plan" description="…" /> },
          { path: 'stock', element: <PlaceholderPage title="Stock" description="…" /> },
          { path: 'compra', element: <PlaceholderPage title="Compra" description="…" /> },
          { path: 'mas', element: <MorePage /> },
        ] },
      ] },
    ] },
    { path: '*', element: <Navigate to="/" replace /> },
  ]
  export const router = createBrowserRouter(routes)
  ```
  Rutas en una constante `ROUTES = { today: '/', plan: '/plan', stock: '/stock', shopping: '/compra', more: '/mas', signIn: '/entrar', signUp: '/crear-cuenta', welcome: '/bienvenida' } as const`.
  - `App.tsx`: `<AuthProvider><RouterProvider router={router} /></AuthProvider>`. Ojo: las guardas usan `useAuth`, así que el provider envuelve al `RouterProvider`.
  - `AppLayout` (DESIGN.md → Layout): `<div className="mx-auto flex min-h-dvh w-full max-w-[560px] flex-col">` + `<main className="flex-1 px-4 pt-6 pb-[calc(96px+env(safe-area-inset-bottom))]">` + `<Outlet/>` + `<BottomNav/>`.
  - `BottomNav` (DESIGN.md → Navigation, `nav-bar` y `nav-item-active`): `<nav aria-label="Principal">` fija abajo y centrada en el mismo ancho máximo, separada 10 px de los bordes (`inset-x-2.5 bottom-[calc(10px+env(safe-area-inset-bottom))]`), `bg-card rounded-sheet p-1.5 shadow-flotante`. 5 `NavLink`: Hoy (`/`, con `end`), Plan, Stock, Compra, **Más**, con iconos Lucide de 20 px y `strokeWidth={1.9}` (`Sun`, `CalendarDays`, `Package`, `ShoppingBasket`, `Ellipsis`). Texto de 11px/600 debajo; inactivos en `text-muted-foreground`, activo en `text-foreground` con el icono sobre una píldora `bg-secondary rounded-full w-[52px] h-7`. La transición de la píldora usa `duration-200 ease-standard` y `motion-reduce:transition-none`. `NavLink` pone `aria-current="page"` solo. Cada enlace ocupa 1/5 del ancho y ≥ 44 px de alto.
  - `PlaceholderPage`: `PageHeader` con el título + `Card` con la descripción en `text-muted-foreground`. Sin eyebrow.
- **MIRROR**: DESIGN.md (Layout, Navigation, Shapes), PRODUCT.md (voz).
- **IMPORTS**: `createBrowserRouter, RouterProvider, NavLink, Outlet, Navigate, type RouteObject` de `react-router`; iconos de `lucide-react`.
- **GOTCHA**: En tests no usar `router` (BrowserRouter) sino `createMemoryRouter(routes, { initialEntries: ['/plan'] })`; por eso se exporta `routes`. El export de `routes` + `router` desde un `.tsx` sin componentes no dispara `only-export-components`.
- **VALIDATE**: Test de `BottomNav`: 5 enlaces, el activo con `aria-current="page"`. Test de `App`: sin sesión muestra «Entrar».

### Task 8: Pantallas de entrar, crear cuenta y bienvenida
- **ACTION**: Añadir componentes shadcn y crear `SignInPage`, `SignUpPage`, `WelcomePage`.
- **IMPLEMENT**:
  - `node node_modules/shadcn/dist/index.js add input label card` y comprobar que importan `cn` de `@/lib/utils`.
  - `SignInPage`: formulario con `<Label htmlFor>` + `<Input type="email" autoComplete="email">` y `<Input type="password" autoComplete="current-password">`; botón «Entrar» (deshabilitado y con texto «Entrando…» mientras envía); `supabase.auth.signInWithPassword`; error con `authErrorMessage` en `<p role="alert">`; al entrar navega a `location.state?.from?.pathname ?? '/'`. Enlace «¿No tienes cuenta? Créala».
  - `SignUpPage`: igual con `signUp` y `autoComplete="new-password"`, mínimo 6 caracteres validado en cliente; si `data.session` es null (confirmación activada en remoto), mostrar «Te hemos enviado un email para confirmar la cuenta.».
  - `WelcomePage`: si ya tiene membresía → `<Navigate to="/" replace />`. `PageHeader` «Aún no tienes casa» + subtítulo «Crea la tuya o únete con el código que te pasen.». `Segmented` con «Crear casa» / «Tengo un código»; debajo, una `Card` con el formulario elegido: (nombre de la casa + tu nombre → «Crear mi casa») o (código + tu nombre → «Unirme»). El campo del código lleva `inputMode="text" autoCapitalize="characters"` y `text-quantity` para los caracteres. Al terminar, `refreshMembership()` y navegar a `/`.
  - Maquetación común (DESIGN.md): una columna, márgenes de 16 px, formularios dentro de `Card`, `Label` encima del campo en `text-label`, 12 px entre campos, un único botón primario a todo el ancho por tarjeta. Errores en `<p role="alert" className="text-destructive text-sm">` junto al botón (nunca solo color: el texto explica el error). Las pantallas de entrar y crear cuenta no llevan `BottomNav`.
- **MIRROR**: Voz de PRODUCT.md: tuteo breve; botones con la acción. Componentes de DESIGN.md (Buttons, Inputs, Cards).
- **IMPORTS**: `Button`, `Input`, `Label`, `Card` de `@/components/ui/*`; `Segmented`, `PageHeader` de `@/components/*`; `useNavigate, useLocation, Link` de `react-router`.
- **GOTCHA**: `required` y `type="email"` nativos + validación propia (happy-dom no hace validación de restricciones al enviar; testear la validación propia, no la nativa). No guardar la contraseña en ningún estado más allá del formulario.
- **VALIDATE**: Tests con `userEvent`: envío correcto llama al cliente con los valores; error mostrado traducido; botón deshabilitado mientras envía; bienvenida crea y se une.

### Task 9: Pantalla «Más» con la sección «Casa»
- **ACTION**: Crear `src/pages/MorePage.tsx` (pestaña «Más»; en fases posteriores alojará perfiles, catálogo y ajustes).
- **IMPLEMENT**: `PageHeader` «Más»; título de sección (`text-section`, 18 px encima y 8 px debajo) con el nombre de la casa. `Card` con la lista de miembros: `PersonDot` (color `person-1`/`person-2` **y** nombre, Name-Beside-Color Rule), «(tú)» junto al usuario actual y `Badge` neutro «Administra»/«Consulta» a la derecha; filas ≥ 48 px. Si admin: `Card` «Código para invitar» con el código en `text-quantity` (`formatInviteCode`) y un icon button de 44×44 «Copiar código» (`Copy` de Lucide, `aria-label`), feedback «Copiado» con `aria-live="polite"`; botón `outline` «Cambiar nombre» que muestra un `Input` + «Guardar». Si viewer: «Solo {nombre del admin} puede cambiar los datos de casa.» en `text-muted-foreground`. Botón `outline` «Salir» → `signOut()`. Constante `ROLE_LABEL = { admin: 'Administra', viewer: 'Consulta' } as const`.
- **MIRROR**: Task 8; DESIGN.md (Chips, Cards, Buttons, Typography).
- **IMPORTS**: `fetchMembers`, `fetchInviteCode`, `renameHousehold`, `formatInviteCode`; `useAuth`; `Badge`, `Card`, `Button`, `Input`; `PersonDot`, `PageHeader`.
- **GOTCHA**: `navigator.clipboard` no existe en contextos inseguros ni siempre en happy-dom: comprobar y, si falta, seleccionar el texto y mostrar «Mantén pulsado para copiar». Tras renombrar, `refreshMembership()`.
- **VALIDATE**: Tests para admin (ve código, puede renombrar) y viewer (no ve código ni edición).

### Task 10: E2E, despliegue y documentación
- **ACTION**: Reemplazar `e2e/home.spec.ts` por `e2e/auth.spec.ts`; crear `vercel.json`; actualizar `.env.example` y `CLAUDE.md`.
- **IMPLEMENT**:
  - E2E (requiere `npm run db:start` y `.env.local` apuntando a local): crear cuenta con email único `admin+${Date.now()}@test.local` → bienvenida → crear casa → ve «Hoy» → navega a «Más» y lee el código → sale → crea segunda cuenta → se une con el código → en «Más» ve «Consulta» y no ve el código. Añadir en `playwright.config.ts` un segundo proyecto `mobile-390-dark` (`viewport: { width: 390, height: 844 }`, `colorScheme: 'dark'`, `hasTouch: true`, `isMobile: true`) para cubrir los 390 px y el modo oscuro que pide CLAUDE.md; en él, comprobar que `<html>` tiene la clase `dark`.
  - **Cierre de UI (CLAUDE.md «Diseño»)**: revisar entrar, bienvenida, Hoy y Más a 390 px en claro y oscuro (navegador integrado o capturas de Playwright) y pasar `/impeccable critique` sobre esas pantallas; corregir lo que salga antes de dar la fase por terminada. Esta fase **implanta** el sistema de DESIGN.md sin cambiarlo; si durante la implementación hubiera que cambiar algún token o componente, actualizar `DESIGN.md` con `/impeccable document`.
  - `vercel.json`: `{ "rewrites": [{ "source": "/(.*)", "destination": "/index.html" }] }`.
  - `.env.example`: comentario con los valores locales (`http://127.0.0.1:54321` y la anon key que imprime `supabase start`).
  - `CLAUDE.md`: añadir los scripts `db:*`, «Docker debe estar arrancado», y la plantilla RLS de la Task 2 como norma para las tablas nuevas.
- **MIRROR**: `e2e/home.spec.ts`, formato de CLAUDE.md.
- **GOTCHA**: `playwright.config.ts` hace `npm run build && npm run preview`: Vite incrusta las variables de `.env.local` en el build, así que el E2E usa la base local. El email `@test.local` lo acepta GoTrue local con confirmaciones desactivadas.
- **VALIDATE**: `npm run test:e2e` en verde.

---

## Testing Strategy

### Unit Tests

| Test | Input | Expected Output | Edge Case? |
|---|---|---|---|
| `formatInviteCode` | `'ABCD1234'` | `'ABCD-1234'` | No |
| `joinHousehold` valida código | `'ab-12'` | error «El código tiene 8 caracteres.» sin llamar a RPC | Sí |
| `joinHousehold` normaliza | `' abcd-1234 '` | RPC con `code: 'ABCD1234'` | Sí |
| `createHousehold` nombre vacío | `'  '` | error, sin RPC | Sí |
| `renameHousehold` como viewer | RLS devuelve `[]` | error «Solo quien administra…» | Sí |
| `fetchMyMembership` sin hogar | `data: null` | `{ data: null, error: null }` | Sí |
| `authErrorMessage` | cada código de la tabla y uno desconocido | texto en español | Sí |
| `useAuth` fuera del provider | — | lanza error claro | Sí |
| `RequireAuth` | loading / signedOut / signedIn | spinner / redirige a `/entrar` / outlet | No |
| `RequireHousehold` | sin membresía | redirige a `/bienvenida` | No |
| `RequireAdmin` | viewer | redirige a `/mas` | No |
| `BottomNav` | ruta `/stock` | 5 enlaces (Hoy, Plan, Stock, Compra, Más), «Stock» con `aria-current` | No |
| `applySystemTheme` | `matchMedia` oscuro → claro | añade y luego quita `.dark` de `<html>`; la limpieza quita el listener | Sí |
| `Segmented` | clic en la 2.ª opción | `aria-pressed="true"` solo en ella; llama a `onChange` | No |
| `PersonDot` | `name="Pareja"`, `person={2}` | muestra el texto «Pareja» (nunca solo el punto) | No |
| `SignInPage` error | credenciales malas | alerta «El email o la contraseña no coinciden.» | Sí |
| `WelcomePage` con membresía | membresía existente | redirige a `/` | Sí |
| `MorePage` admin/viewer | rol | ve / no ve el código y la edición | No |

### Database Tests (pgTAP)
Ver Task 3: crear hogar, doble alta, unión con código, código inválido, hogar lleno, viewer no edita, viewer no ve el código, intruso no ve nada, nadie inserta miembros directamente.

### Edge Cases Checklist
- [x] Entrada vacía (nombres, código)
- [x] Tamaño máximo (nombre > 60 / > 40 → CHECK de BD y validación cliente)
- [x] Código con guion, minúsculas y espacios
- [x] Acceso concurrente: dos personas usando el mismo código a la vez → la segunda recibe `household_full` (la PK + `unique (user_id)` y el recuento; aceptable para n=2)
- [x] Fallo de red: errores desconocidos → mensaje genérico, el botón vuelve a habilitarse
- [x] Permiso denegado: viewer en rutas de admin y updates sin filas

---

## Validation Commands

### Static Analysis
```bash
npm run typecheck
```
EXPECT: cero errores de tipos

```bash
npm run lint
```
EXPECT: sin errores de oxlint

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

### Database Validation
```bash
npm run db:reset
```
```bash
npm run db:test
```
```bash
npx supabase db lint
```
EXPECT: migración aplicada, pgTAP en verde, sin avisos de seguridad

### Build y E2E
```bash
npm run build
```
```bash
npm run test:e2e
```
EXPECT: build correcto; flujo admin + viewer en verde

### Design Validation
```bash
grep -rnE "#[0-9A-Fa-f]{3,8}\b|rgba?\(" src --include=*.tsx
```
EXPECT: sin resultados (colores solo por tokens)

- [ ] Pantallas a 390 px en claro y en oscuro (capturas)
- [ ] `/impeccable critique` sobre entrar, bienvenida, Hoy y Más; arreglados los problemas que encuentre
- [ ] Do's/Don'ts de DESIGN.md: sin degradados, sin cristal, sin bordes laterales de color, sin eyebrows, sin emojis, una sola familia tipográfica

### Manual Validation
- [ ] En `npm run dev` a 390 px: crear cuenta, crear casa, navegar por las 5 pestañas
- [ ] En otro navegador/perfil: crear la cuenta de la pareja y unirse con el código
- [ ] La pareja no ve el código ni puede renombrar
- [ ] Cambiar el tema del sistema con la app abierta: pasa a Huerta oscuro sin recargar
- [ ] Todas las zonas táctiles ≥ 44 px (filas ≥ 48 px) y foco visible con teclado
- [ ] Recargar en `/stock` mantiene la ruta y la sesión

---

## Acceptance Criteria
- [ ] usuario 1 y su pareja inician sesión con cuentas distintas (señal de éxito del PRD)
- [ ] La pareja no puede editar (UI y RLS)
- [ ] Los tests de RLS demuestran el aislamiento entre hogares
- [ ] Layout móvil con navegación inferior y rutas protegidas por sesión y rol
- [ ] Todas las validaciones pasan; cobertura ≥ 80 %
- [ ] Coincide con `DESIGN.md` (tokens, componentes y reglas con nombre) y ha pasado `/impeccable critique`

## Completion Checklist
- [ ] Código sigue los patrones descubiertos (comillas simples, sin `;`, exports con nombre, alias `@/`)
- [ ] Errores en español con causa y arreglo
- [ ] Sin `console.log`
- [ ] Tests AAA en español, consultas por rol
- [ ] Sin valores mágicos: rutas y roles en constantes (`ROUTES`, `ROLE_LABEL`)
- [ ] CLAUDE.md y `.env.example` actualizados
- [ ] Sin alcance extra (ver NOT Building)

## Risks
| Risk | Likelihood | Impact | Mitigation |
|---|---|---|---|
| Límite de 2 proyectos activos del plan gratuito (ya hay 2) | A | M | Desarrollar y testear todo en local; antes de desplegar, el usuario decide pausar un proyecto o usar otra organización y aplica la migración con `supabase link` + `supabase db push` |
| Supabase CLI no se instala por `allow-scripts` | M | M | `scoop install supabase` como alternativa |
| Recursión o lentitud en políticas de `household_members` | M | A | Helpers `security definer` en `private`, envueltos en `(select …)`, índice en `user_id` |
| Grants por columna rompen `select('*')` | M | B | Columnas explícitas en todas las consultas a `households`; cubierto por tests |
| Confirmación de email en remoto bloquea el alta | M | B | La UI muestra el aviso de confirmación; decidir en el despliegue si se desactiva |
| Los componentes shadcn traen estilos que contradicen DESIGN.md (anillos `ring-3`, `h-8`, bordes en tarjetas) | A | M | Task 5 los ajusta explícitamente; la validación de diseño lo comprueba |

## Notes
- Decisión: unión de la pareja por **código de invitación** (8 caracteres, visible solo para el admin) en lugar de invitación por email: no necesita service role, ni Edge Function, ni SMTP, y cuesta 0 €.
- Decisión: `react-router` 7 en modo data (`createBrowserRouter`) por ser el estándar y permitir `createMemoryRouter` en tests.
- Decisión: un hogar por usuario (`unique (user_id)`) y máximo 2 miembros, según el PRD (n=1, dos personas).
- La plantilla RLS de la Task 2 (`household_id` + `is_household_member` para leer + `is_household_admin` para escribir) es el contrato para todas las tablas de las fases 2–10.
- `color` p1/p2 en `household_members` cumple «cada persona tiene un color propio, siempre acompañado de su nombre» (PRODUCT.md) y se pinta con `--person-1/2`.
- La 5.ª pestaña se llama «Más» (DESIGN.md → Navigation); la gestión de la casa vive dentro de ella como primera sección.
