# Táper

PWA móvil para gestionar el plan de comidas y la despensa compartida de una casa (varios usuarios por hogar, siempre online).

## Stack

- Vite 8 + React 19 + TypeScript 7 (alias `@/` → `src/`)
- Tailwind v4 + shadcn/ui (base Radix, preset Nova)
- Supabase (Postgres, Auth, RLS) vía `src/lib/supabase.ts`
- PWA con `vite-plugin-pwa` (sin modo offline)
- Vitest + Testing Library (happy-dom), Playwright para E2E en viewport móvil
- Despliegue en Vercel: automático en cada fusión a `master` (producción)

## Comandos

```bash
npm run dev            # servidor de desarrollo
npm run build          # typecheck (tsc -b) + build de producción
npm run typecheck
npm run lint           # oxlint
npm test               # tests unitarios
npm run test:coverage  # exige 80% de cobertura
npm run test:e2e       # Playwright (requiere: npx playwright install chromium)
npm run generate-brand-assets  # regenera iconos web y Android desde assets/brand/taper-icono.svg
npm run db:start       # Supabase local (requiere Docker Desktop arrancado)
npm run db:stop        # para Supabase local
npm run db:reset       # reaplica migraciones y seed
npm run db:test        # tests pgTAP de RLS (supabase/tests)
npm run db:types       # regenera src/types/database.ts (tras cambiar el esquema)
```

## CI

- `.github/workflows/ci.yml` corre en cada PR y en `master`: typecheck, lint, tests con cobertura, build y MCP (job `checks`); y, con Supabase local en Docker, pgTAP (`supabase test db`) y todo el E2E de Playwright (job `database`). Es la puerta antes de fusionar: no se fusiona con algo en rojo, y los hilos no tienen que ejecutar la suite entera.
- En local (y en los hilos) solo comprobaciones rápidas de lo tocado: `npm run typecheck`, `npm run lint` y los tests de los ficheros afectados (`npx vitest run <ruta>`). pgTAP y E2E, solo si hay Docker y el cambio los toca; si no, los hace el CI.
- Si el CI falla, se mira el log de la PR y se arregla solo lo que falló. Un test E2E que falle solo en CI: descargar el artefacto `playwright-report`.

## Notas

- Variables de entorno: copiar `.env.example` a `.env.local`. Nunca commitear `.env*` salvo `.env.example`.
- Migraciones en producción (proyecto Supabase `uweuyuntaatindibplzs`): **se aplican solas al fusionar en `master`**, si el CI pasa (`.github/workflows/migrate.yml`, llamado desde `ci.yml`; `scripts/apply-migrations.mjs`; secreto `SUPABASE_ACCESS_TOKEN` con escritura en la base de datos). Producción guarda cada migración con la fecha en que se aplicó (`20261113081358_households`…) y no con la del repo, así que `npx supabase db push` no sirve: el script compara por **nombre** (sin la fecha) y solo mira las posteriores a `BASELINE` (`20261223120000`); si hay más de 5 pendientes aborta. Orden en `master`: CI → migraciones → Edge Functions (`deploy-functions.yml`, que depende de `migrate`). Vercel construye en paralelo, pero el build de producción espera (`scripts/wait-for-migrations.mjs`, `buildCommand` de `vercel.json`, hasta 40 min) a que las migraciones del repo estén aplicadas; si no llegan, falla y sigue el despliegue anterior (tras arreglar el CI, «Redeploy» en Vercel). Haz igualmente las migraciones compatibles hacia atrás (el cliente viejo convive un rato con el esquema nuevo). Comprueba con `list_migrations`. Para ver las pendientes sin aplicar: Actions → «Aplicar migraciones» → Run workflow (dry run por defecto). Los secretos de funciones (`supabase secrets set`) siguen siendo manuales; para forzar un despliegue de funciones: Actions → «Desplegar Edge Functions».
- Repositorio público: no commitear datos personales reales (medidas, salud, nombres de la casa, tickets con tienda/teléfono) ni claves. Ejemplos y fixtures, siempre con datos demo. Antes de subir algo sensible, pasa `gitleaks detect` sobre el cambio. Historial limpio desde el 17-12-2026; el repo anterior (privado) está archivado.
- Seguridad de datos: todo acceso se filtra por hogar con políticas RLS en Supabase; la anon key es pública.
- Plantilla RLS para toda tabla de dominio nueva (ver `supabase/migrations/*_households.sql`): `household_id uuid not null references households on delete cascade`, índice sobre `household_id`, SELECT con `household_id = any ((select private.my_household_ids())::uuid[])` (una vez por consulta; una función que recibe la fila se repite en cada una y `rls_once_per_query.test.sql` lo rechaza); INSERT/UPDATE/DELETE según el tipo de dato: compartido de la casa (catálogo, dietas, stock, compra, plan…) → `(select private.is_household_member(household_id))`; personal (perfil, medidas) → `private.can_edit_person(household_id, user_id)` (la propia persona o el admin, fase 2); ajustes globales de la casa → `is_household_admin`. Siempre `to authenticated`, y un test pgTAP en `supabase/tests`. Consultar `households` con columnas explícitas (`invite_code` no es legible).
- Usuarios demo locales (`supabase/seed.sql`, se cargan con `npm run db:reset`): `dani@demo.test` (admin) y `ana@demo.test`, contraseña `demo-1234`, casa «Casa Demo» con catálogo, medidas y dieta. Al añadir tablas de dominio nuevas, ampliar el seed.
- Datos de referencia que deben existir en producción (catálogo inicial) van en migraciones con RPC idempotente, no en `seed.sql`, que solo corre en local. Tablas hijas con FK compuesta `(household_id, x_id)` hacia la tabla padre (con `unique (household_id, id)`) para que nada cruce de hogar; acción por defecto NO ACTION, no RESTRICT (RESTRICT rompería el borrado en cascada del hogar).
- Supabase local usa los puertos 563xx (otros proyectos de esta máquina ocupan 543xx y 553xx); la URL y la anon key salen de `npx supabase status` y van en `.env.local`. El E2E incrusta `.env.local` en el build: si cambia, parar el `vite preview` que quede en el puerto 4173.
- En el paquete principal solo van las cuatro pestañas principales, «Más» y el acceso; cualquier otra pantalla se declara en `src/routes/router.tsx` con `lazyScreen` (cabecera real y esqueleto mientras llega su código). `npm run build` avisa si un paquete pasa de 600 kB.
- Arranque: lo que no haga falta para pintar la primera pantalla espera a `whenUncovered` (`src/lib/splash.ts`). La casa de la sesión se recuerda en el móvil (`src/auth/membershipCache.ts`) y se comprueba por detrás. `/assets/` se guarda un día (`vercel.json`) y queda fuera de la reescritura a `index.html`: un trozo que ya no existe da 404, no HTML. No lo subas a un año con `immutable`: Vercel pone la misma cabecera a los 404 y, si ese trozo vuelve (al revertir), el móvil seguiría sin él; entre visitas ya lo guarda el service worker.
- pdf.js y mammoth se importan dinámicamente y sus chunks no se precachean (`globIgnores` en `vite.config.ts`); si cambian los nombres de chunk, comprobar el tamaño del precache en `npm run build`.
- shadcn: `npx shadcn` falla por el `allow-scripts` global de npm. Usar `node node_modules/shadcn/dist/index.js add <componente>`.
- Tras añadir componentes shadcn, comprobar que importan `cn` de `@/lib/utils` y no del paquete npm `cn`.
- Validación de JSON externo con zod 4 (`src/lib/dietSchema.ts`, mensajes en español con `z.config(z.locales.es())`); la importación de dietas es lógica pura en `src/lib/diet*.ts` y `ImportDietPage` solo orquesta.
- Tests con `happy-dom`, no `jsdom` (jsdom tarda ~60 s en arrancar en esta máquina y Vitest hace timeout).
- Textos de la interfaz en español.

## Notas por área

El detalle de cada área está en `.claude/rules/` y se carga solo al tocar sus ficheros (`paths`). Al planificar una issue o tocar un área sin haber abierto aún sus ficheros, lee antes su regla. Las notas de una issue nueva van a la regla de su área (o a una nueva con sus `paths`), no a este fichero.

- [`break-ui.md`](.claude/rules/break-ui.md): Comprobación con datos incómodos antes de marcar lista una PR de interfaz (issue 351).
- [`importacion-y-catalogo.md`](.claude/rules/importacion-y-catalogo.md): Importación de dietas (Gemini, revisión, genéricos).
- [`alimentos-y-platos.md`](.claude/rules/alimentos-y-platos.md): Ficha de alimento, búsqueda de macros, crear sin salir y platos.
- [`stock-y-compra.md`](.claude/rules/stock-y-compra.md): Stock, envases, congelador y paquetes de carnicería.
- [`lista-de-la-compra.md`](.claude/rules/lista-de-la-compra.md): Lista de la compra, productos de casa y ticket de Mercadona.
- [`notificaciones.md`](.claude/rules/notificaciones.md): Notificaciones: Web Push y push nativo (fases 10 y 12b).
- [`android-y-salud.md`](.claude/rules/android-y-salud.md): APK de Android y Health Connect (fase 12a).
- [`consumo-y-plan.md`](.claude/rules/consumo-y-plan.md): Confirmar comidas, consumo, autoconfirmación, comida puntual y estimación.
- [`plan-y-rotacion.md`](.claude/rules/plan-y-rotacion.md): Plan, rotación, ausencias y opciones propias.
- [`proteina-y-motor.md`](.claude/rules/proteina-y-motor.md): Motor de cantidades, barras de «Hoy», proteína y batido.
- [`mercadona.md`](.claude/rules/mercadona.md): Surtido de Mercadona y Open Food Facts (fase 11).
- [`cache-de-datos.md`](.claude/rules/cache-de-datos.md): Caché de lecturas entre pantallas, invalidación al guardar y datos frescos (issue 209).
- [`mcp.md`](.claude/rules/mcp.md): MCP de solo lectura para Claude y Muse (fase 26, ruta B).
- [`etapas-objetivo.md`](.claude/rules/etapas-objetivo.md): Etapas del objetivo por fechas (fase 62).
- [`lector-nutricionista.md`](.claude/rules/lector-nutricionista.md): Acceso de solo lectura del nutricionista: invitación, informe y sus vistas (fase 59).

## Diseño

- `PRODUCT.md` (producto, voz) y `DESIGN.md` (tokens y reglas visuales, estilo «Táper» + paleta «Huerta») son la fuente de verdad del diseño. `.impeccable/design.json` es su anexo legible por máquina.
- Todo plan (`/prp-plan`) que toque UI incluye `DESIGN.md` y `PRODUCT.md` como lectura obligatoria P0 y rellena su sección «UX Design» con los componentes y tokens de `DESIGN.md`.
- Boceto previo (aprobado por el usuario) solo para cambios de UI **grandes**: una pantalla nueva, rediseñar una tarjeta o cambiar el patrón de un grupo de controles (p. ej. enlaces → botones). Un botón o texto suelto que encaja a todas luces no lo necesita. Esto prevalece sobre la autonomía.
- Cómo se hace el boceto: lo diseña un subagente con `model: opus` (mejor diseño), a 390 px, en claro y oscuro, con los tokens de `src/index.css`, datos demo y los estados que importen (vacío, con datos, error) y, una vez aprobado, la implementación la hacen subagentes con `model: sonnet`. Desde el 18-12-2026 el boceto se construye como **artefacto de Claude** (no como HTML adjunto), para que usuario 1 pueda señalar un elemento y mencionarlo en el chat; se enlaza en el mensaje. Los HTML antiguos de `/mnt/project-files/bocetos/` se quedan como están. Nunca como enlace a un fichero de GitHub (ahí solo se ve el código).
- **Todo boceto sale ya con sus animaciones** (no como añadido posterior) y se verifica con `impeccable animate` antes de enseñarlo: se sigue `.claude/skills/impeccable/reference/animate.md` (tesis de movimiento, reglas de «Movimiento» de `DESIGN.md`, ruta `prefers-reduced-motion`) y su «Verify» sobre el HTML del boceto (`motion-capture` de cada interacción, normal y reducido, y el revisor de movimiento). Esto no es abrir la app: las capturas son solo del boceto y para el agente. `motion-capture` no sirve para secuencias encadenadas por temporizador (JavaScript): esas se graban fotograma a fotograma con Playwright a cámara lenta. El boceto permite repetir cada animación (mejor, además, con un botón «Cámara lenta»), y la spec de la issue las recoge para que la implementación las respete. Si la verificación no se puede ejecutar, se dice al entregar el boceto; no se da por hecha. Vale también para bocetos de cambios pequeños si se hacen.
- Colores solo vía tokens semánticos de `src/index.css` (variables shadcn + `--warning*`, `--person-1/2`), nunca hex sueltos en componentes. Modo oscuro solo por `prefers-color-scheme` (variante `dark:` = media query, sin clase `.dark`). Usar las utilidades `rounded-card/inner/control/sheet/check` y `shadow-recipiente/ahora/flotante/elegido`.
- **Toda carga lleva su esqueleto.** Una pantalla, menú, hoja o apartado nuevo que tenga estado de carga se entrega con un esqueleto con su forma real, en el mismo cambio: nunca texto «Cargando…», spinner a pantalla ni hueco en blanco. Van en `src/components/screenSkeletons.tsx` (el lector, en `pages/reader/skeletonShapes.tsx`), sobre `SkeletonFrame` de `Skeleton.tsx` (200 ms de espera, pulso, anuncio accesible); la cabecera y la navegación que no dependan de datos se pintan reales. Si cambia la retícula de una pantalla, cambia su esqueleto. Quedan fuera las acciones en curso (botón «Guardando…», búsquedas en marcha), la guarda de sesión y los avisos opcionales que pueden no llegar a salir. `screenSkeletons.test.tsx` falla si vuelve a aparecer un texto de carga. Ver «Esqueletos de carga» en `DESIGN.md`.
- Fuente única Figtree; cantidades con `tabular-nums`; zonas táctiles ≥ 44 px; iconos Lucide.
- Al cerrar una tarea de UI: pasar `/impeccable critique` o `/impeccable audit` sobre ella (sobre el código y `DESIGN.md`) y, si cambia el sistema visual, actualizar `DESIGN.md` con `/impeccable document`. Los agentes **no abren la app ni hacen capturas**: la revisión visual la hace usuario 1 en la preview de Vercel de la PR.
- **Break UI antes de marcar ready**: toda PR que cambie la interfaz pasa los casos con datos incómodos de [`break-ui.md`](.claude/rules/break-ui.md) sobre las pantallas tocadas y anota el resultado en la PR. Un caso que rompa lo que cambia bloquea el ready.
- Revisión visual por preview: Vercel comenta cada PR con una tabla cuya columna «Preview» lleva la URL (alias estable de la rama, la misma tras cada push). Se lee con `gh api repos/daniramirezvaquero/dieta-y-stock/issues/<n>/comments` (comentario de `vercel[bot]`, enlace `[Preview](…)`), o con el MCP de Vercel (`get_deployment` / `list_deployments`) si el comentario aún no está. Si la PR cambia la UI, el agente la anuncia con **«Ya puedes revisar la preview»**, el enlace y unos pasos concretos: pantalla donde entrar, datos o usuario demo, qué mirar (a 390 px, claro y oscuro, textos largos o plurales que no desborden) y qué comparar con lo anterior. No espera la revisión: sigue el flujo normal y fusiona con el CI en verde; si usuario 1 encuentra algo, se arregla en otra PR.

## Backlog y coordinación

- El backlog vive en **GitHub Issues**: etiquetas de tipo (`fase` capacidad nueva o cambio de producto, `mejora` pulido sin funcionalidad nueva, `bug` algo que hoy funciona mal, `suelto` tarea menor), de carril (`interfaz`, `mcp-servidor`, `motor-datos`) y `bloqueado` cuando aplica. En issues, PR y docs, las personas son «usuario 1» / «usuario 2» y «el nutricionista». Si un tema ya tenía número histórico, se conserva en el título («Mejora 89: …»). No hay ficheros de estado en el repo: nada de listas de pendientes ni diarios de avance en markdown. `docs/producto.md` guarda solo producto y decisiones.
- Se trabaja desde una issue: el hilo lee la issue y la regla de su área, y la PR la referencia con `Closes #N` para cerrarla al fusionar. Lo que quede a medias o aparezca por el camino se apunta como issue nueva o comentario en la misma, no en un fichero.
- Coordinador: propone la siguiente issue desde el backlog abierto y abre un hilo trabajador por issue. No reanalices todo el backlog en cada «¿cómo seguimos?». Puede abrir un hilo por carril a la vez (interfaz, MCP y servidor, motor y datos) si no comparten ficheros, ni migración, ni dependen una de otra; dos issues del mismo carril van en serie.
- Una decisión de producto nueva se anota en `docs/producto.md` (Decisions Log, con fecha y motivo) en el mismo cambio que la aplica; las notas técnicas, a la regla de su área.
