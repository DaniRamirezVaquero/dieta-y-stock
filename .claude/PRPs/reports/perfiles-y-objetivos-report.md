# Informe de implementación: Perfiles y objetivos (fase 2)

## Resumen
Perfil por persona (sexo, nacimiento, altura, actividad, objetivo, ajuste %, g/kg), histórico de medidas y cálculo puro del objetivo diario (Katch-McArdle con % de grasa; Mifflin-St Jeor si no lo hay). La pantalla Más muestra el objetivo de las dos personas lado a lado y `/mas/perfil/:userId` tiene objetivo con desglose, formulario de perfil e histórico de medidas. Cada persona edita lo suyo, el admin lo de cualquiera del hogar (`private.can_edit_person`).

## Plan vs realidad

| Métrica | Plan | Real |
|---|---|---|
| Complejidad | Large | Large |
| Archivos | ~20 | 28 (incluye `dates.ts`, `sources.ts`, capturas) |

## Tareas

| # | Tarea | Estado | Notas |
|---|---|---|---|
| 1 | Migración `profiles` | Hecho | `20261101120000_profiles.sql` |
| 2 | pgTAP de RLS | Hecho | 14 aserciones nuevas |
| 3 | Tipos generados | Hecho | `db:types`, diff aditivo (no usar `oxfmt`: reformatea todo el fichero) |
| 4 | `result.ts`, `decimal.ts` | Hecho | |
| 5 | `targets.ts` | Hecho | Vectores del plan, 100 % cubierto |
| 6 | `profiles.ts` | Hecho (con desviación) | ver abajo |
| 7 | `SelectField` | Hecho | |
| 8 | `TargetSummary` | Hecho | |
| 9 | Rutas | Hecho | «Más» sigue activa en `/mas/perfil/...` (test) |
| 10 | `ProfilePage` | Hecho | |
| 11 | Sección en Más | Hecho | |
| 12 | E2E | Hecho | `e2e/profiles.spec.ts` |
| 13 | Cierre de UI | Parcial | capturas hechas; `/impeccable critique` **no** pasado |

## Validación

| Nivel | Estado | Notas |
|---|---|---|
| typecheck | OK | |
| lint | OK | 0 errores; avisos previos + `Date` en render (mismo patrón que `TodayPage`) |
| tests | OK | 167 tests; cobertura global 96 % líneas |
| db:reset / db:test / db lint | OK | 28 aserciones pgTAP, lint limpio |
| build | OK | |
| e2e | OK | 9 pasan, 1 omitido (tema oscuro en proyecto claro) |
| hex/rgba en `.tsx` | OK | ninguno fuera de `components/ui` |

## Desviaciones
1. **`saveProfile` no usa `upsert`**: `ON CONFLICT DO UPDATE` escribe `household_id`/`user_id`, que no tienen grant de UPDATE (a propósito), y fallaba con 42501 en la base real (los tests unitarios con mock no lo detectaban; lo cazó el E2E). Ahora hace `update` y, si no hay fila, `insert`.
2. `saveProfile`/`saveMeasurement` reciben `today` (YYYY-MM-DD) para validar fechas de forma determinista.
3. Añadidos `src/lib/dates.ts` (formato UTC y `todayISO`) y `src/pages/profile/sources.ts`.
4. `ProfilePage` actualiza el estado con funciones (`setState(current => …)`) para evitar pisar medidas si perfil y medida se guardan casi a la vez (detectado en un E2E de capturas).
5. Se creó `.env.local` (ignorado por git) con la URL y anon key locales para el E2E.

## Pendiente / seguimiento
- Pasar `/impeccable critique` sobre Más y perfil (no ejecutado en esta sesión) y, si cambia el sistema visual, `/impeccable document`.
- Validación manual del usuario 1 con sus medidas reales (success signal del PRD).
- Al fusionar con la fase 3: regenerar `src/types/database.ts` (no resolver a mano) y unificar `src/lib/result.ts` si la fase 3 lo crea distinto.
- Con una sola persona en el hogar, su panel ocupa media fila en Más hasta que la pareja se una.

## Capturas
`.claude/PRPs/reports/shots/f2-mas-{light,dark}.png`, `f2-perfil-{light,dark}.png` (390 px).
