---
paths:
  - "src/reader/**"
  - "src/pages/reader/**"
  - "src/lib/reader*"
  - "src/pages/profile/{ReaderSection,VisitCheckbox}*"
  - "supabase/functions/reader/**"
  - "supabase/functions/reader-signup/**"
  - "supabase/functions/_shared/readerSignup*"
  - "supabase/migrations/*reader_links*.sql"
  - "supabase/tests/reader_links*"
  - "scripts/build-mcp.mjs"
---

# Acceso del nutricionista en solo lectura (fase 59, issue 71)

- **Permisos**: el lector no es miembro de la casa y la RLS le niega todas las tablas (lo prueba `reader_links.test.sql`). No añadas políticas de SELECT para él: `meal_confirmations.missing` y `extra_meal_people.missing` revelan el stock. Todo lo que ve sale de la Edge Function `reader`, que comprueba `reader_links` en cada petición y copia el informe campo a campo (`src/reader/report.ts`). Un dato nuevo para él se añade al contrato (`src/lib/readerReport.ts`) y al informe, nunca con un `select *` ni un `...objeto`.
- **Invitación**: `reader_links` solo se escribe con las RPC (`create_reader_invite`, `cancel_reader_invite`, `accept_reader_invite`, `revoke_reader`, `restore_reader`). Un vínculo vivo por persona, 7 días, un solo uso; deshacer la retirada vale 1 h y si no hay otra invitación viva. Quien tiene casa no puede aceptar. La ruta `/invitacion/:token` es pública; la cuenta la crea la función `reader-signup` (`_shared/readerSignup.ts`), porque **el registro público está cerrado en producción** (`signup_disabled`) y en local no: `supabase.auth.signUp` ahí falla siempre. Solo la crea con una invitación abierta. Si al darse de alta falla aceptar, la cuenta ya existe y se reintenta con sesión.
- **Sesión**: sin casa y con vínculo, `AuthProvider` da `reader` y las rutas de la casa llevan a `/lector`. Retirado, `active` es false y sale `AccessRemoved`.
- **Informe**: hasta 28 días (`READER_MAX_DAYS`) y 6 dietas (`READER_MAX_DIETS`). El objetivo de cada día se recalcula con las medidas y la etapa de ese día (no se guarda). En dietas ya resumidas el % según el plan cuenta solo comidas apuntadas. Retocar el plato del plan (gramos, quitar, sustituir, añadir) es «según el plan» si las kcal no se alejan más de `PLAN_MARGIN_KCAL` (150) de lo planificado, y un extra solo sale del plan si pasa de eso (`planMargin.ts`); en dietas ya resumidas todo ajuste es «según el plan». No se distingue lo autoconfirmado.
- **Medidas**: van todas las de la persona (no solo desde la 6.ª dieta); la tabla de Evolución enseña las 7 últimas y «Desde …» y «Cambio» cuentan desde la primera. Cada cifra del cuerpo dice sus fechas y si es medida o tendencia (`BodyChange.basis`).
- **Selector de dieta** (`ScopePicker`, `?dieta=<id>`): Resumen, Días y Dieta enseñan el periodo por defecto (última visita o dieta vigente) o una dieta entera, también anterior (`period.ended`, sus 28 últimos días). `loadReport` solo acepta una de las dietas de `recentDiets`; otra cosa es el periodo por defecto. Con una terminada, `bodyChange` no usa medidas de más de 2 días después y `menu.currentWeek` es null. `ReaderPage` guarda cada informe ya pedido. Evolución y Fotos no cambian: comparan todo.
- **Fotos**: se piden aparte al abrir «Fotos», con direcciones firmadas de 120 s; tras retirar el acceso, una ya emitida dura como mucho eso.
- **Cálculos y titulares** en `src/lib/readerView.ts`; los componentes no calculan. Con Tanita, la grasa y el músculo de básculas de casa no cuentan.
- **Vistas**: `useReaderLayout` elige móvil (< 720), tablet vertical (< 1000), horizontal (< 1360, la principal) o escritorio. `mobile/` y `wide/` son composiciones distintas; comparten `shared/marks.ts` y `shared/EvolutionChart.tsx`. En vertical y escritorio, Resumen y Días son una pantalla. Al cambiar de apartado y de día a la vez, `onTab(tab, day)`: dos escrituras seguidas de la dirección se pisan.
- **Carga**: `ReaderSkeleton` pinta la navegación real y la forma de cada apartado y tamaño (`skeletonShapes.tsx`), con el patrón de `src/components/Skeleton.tsx` (200 ms de espera). Si cambia la retícula de una pantalla, cambia también su esqueleto.
- **Visita**: `body_measurements.visit`, casilla en `MeasurementForm` y en el paso 1 de la revisión (`buildReviewDraft(..., visit)`, null = conservar).
- **Despliegue**: `npm run mcp:build` empaqueta `mcp` y `reader`; `deploy-functions.yml` los despliega al fusionar. En local, la función necesita `npx supabase functions serve reader` tras empaquetar.
- **«Cómo se ha encontrado»** (fase 99): `report.feedback` lleva la última revisión contestada y la anterior (`revision-guiada.md`); `shared/FeedbackCard.tsx` sale en el Resumen de todos los tamaños y sin ninguna no se pinta. La clasificación de cada comida vive en `src/lib/readerDays.ts`.
