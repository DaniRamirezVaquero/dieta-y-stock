# Implementation Report: Fundaciones (auth, hogar, roles, RLS y navegación móvil)

## Summary
Fase 1 del PRD: Supabase Auth (email + contraseña), esquema `households` / `household_members` con roles `admin`/`viewer` y RLS, RPC `create_household` / `join_household` / `get_invite_code`, shell móvil con barra inferior, rutas protegidas por sesión y casa, pantallas Entrar / Crear cuenta / Bienvenida / Más y marcadores de Hoy, Plan, Stock y Compra.

## Assessment vs Reality

| Metric | Predicted (Plan) | Actual |
|---|---|---|
| Complexity | Large | Large |
| Files Changed | ~30 (≈22 nuevos, 8 modificados) | ~50 (nuevos y modificados, con tests) |

## Tasks Completed

| # | Task | Status | Notes |
|---|---|---|---|
| 1 | Supabase local y dependencias | Done | Puertos cambiados a 563xx (los 543xx/553xx los ocupan otros proyectos) |
| 2 | Migración del hogar con RLS | Done | Además: `revoke all` a anon y grants por columna, índice en `created_by` |
| 3 | Pruebas pgTAP de RLS | Done | 12 aserciones; el insert directo usa un id fijo (el intruso no ve hogares) |
| 4 | Tipos y capa de datos | Done | Resultado tipado propio `Result<T>` en lugar de devolver el `Error` de Supabase |
| 5 | Sistema visual y componentes base | Done | Tokens/Figtree ya estaban de commits previos; añadidas utilidades `text-*`; ajustados button, input, card, badge, label |
| 6 | AuthProvider y guardas | Done | `guards.tsx` agrupa las tres guardas; `RequireAdmin` existe pero aún no se usa en rutas |
| 7 | Router, layout y navegación | Done | |
| 8 | Entrar, crear cuenta, bienvenida | Done | `CredentialsForm` y `Field` compartidos |
| 9 | Pantalla Más | Done | |
| 10 | E2E, despliegue y docs | Done | `vercel.json`, `.env.example`, `CLAUDE.md`, proyecto Playwright `mobile-390-dark` |

## Validation Results

| Level | Status | Notes |
|---|---|---|
| Static Analysis | Pass | `tsc -b` sin errores; oxlint con 3 avisos (2 de shadcn, 1 heurístico `set-state-in-effect` en AuthProvider) |
| Unit Tests | Pass | 76 tests, cobertura 98 % líneas / 93,75 % ramas |
| Build | Pass | |
| Database | Pass | `db:reset`, `db:test` (12/12), `db lint` sin errores |
| Integration (E2E) | Pass | 5 pasados, 1 omitido a propósito (tema oscuro solo en su proyecto) |
| Design | Pass | Sin hex ni `rgba` en `.tsx` fuera de `components/ui`; capturas a 390 px en claro y oscuro en `reports/shots/` |

## Deviations from Plan
- **Sin `src/lib/theme.ts` ni clase `.dark`**: `CLAUDE.md` y `DESIGN.md` (posteriores al plan) fijan el modo oscuro por `@media (prefers-color-scheme)`; `applySystemTheme` no hace falta. El E2E comprueba el color de fondo oscuro.
- **Puertos de Supabase local 563xx** en `supabase/config.toml` por conflicto con otros proyectos.
- **`useAuth` + guardas**: `RequireAdmin` y `FullScreenSpinner` viven en `guards.tsx`, no en archivos separados.
- **Limpieza de DOM en tests** (`afterEach(cleanup)` en `src/test/setup.ts`), necesaria porque Vitest va sin `globals`.
- Tipos generados excluidos de la cobertura.

## Issues Encountered
- Docker no estaba arrancado: se inició Docker Desktop.
- `.env.local` quedó con bytes nulos tras una interrupción de sesión; se recreó desde `supabase status`.
- Un `vite preview` huérfano en el puerto 4173 servía un build sin variables y rompía el E2E; documentado en `CLAUDE.md`.

## Not Done / Pending
- `/impeccable critique` sobre Entrar, Bienvenida, Hoy y Más (lo pide `CLAUDE.md` al cerrar una tarea de UI).
- Revisión de código (`/code-review`), commit y PR.
- Proyecto remoto de Supabase y despliegue en Vercel (fuera de alcance, ver Risks del plan).

## Next Steps
- [ ] `/impeccable critique`
- [ ] Code review via `/code-review`
- [ ] Commit y PR via `/prp-pr`
