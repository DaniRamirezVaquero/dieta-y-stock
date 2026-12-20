# Implementation Report: Capacitor + Health Connect (fase 12a — APK Android, peso, % de grasa y actividad)

## Summary
Fase 12a del PRD. La fase 12 se partió el 13-11-2026: el push nativo (FCM) queda para la 12b.

- **APK de Android** con Capacitor 8 (`es.dietaystock.app`). Carga la web de producción (`CAP_SERVER_URL` = `https://gestion-dieta-stock.vercel.app`, en `.env.local`). Solo hay que rehacerlo si cambia lo nativo. Botón atrás nativo (`src/platform/native.ts`).
- **Health Connect** (`@capgo/capacitor-health` v8, solo lectura): peso, % de grasa, pasos y kcal activas y totales de los últimos 30 días.
  - Se sincroniza al abrir la app y al volver tras ≥ 10 min (`src/health/HealthSync.tsx`).
  - También a mano desde «Más › Salud» (`/mas/salud`).
- **Datos**:
  - Medidas en `body_measurements` con origen `health_connect`. La medida manual o de la Tanita del mismo día gana.
  - Actividad en `daily_activity`.
  - Solo escriben las RPC `import_health_measurements` y `sync_daily_activity` (`security invoker`, siempre `auth.uid()`).
- **Objetivo**: con la casilla «Usar mi actividad real» del perfil, gasto = basal × 1,2 + la media de kcal activas de 7 días. Hacen falta al menos 4 días con datos; si no, se usa el nivel fijo. Si un día solo trae kcal totales, las activas se calculan como totales − basal. Sin la casilla, el cálculo es idéntico al de antes.
- **Avisos en el APK**: un texto explica que, hasta la 12b, los avisos llegan por la PWA.

## Assessment vs Reality

| Metric | Predicted (Plan) | Actual |
|---|---|---|
| Complexity | Large | Large |
| Files Changed | ~35 + `android/` | 36 modificados y ~20 nuevos con tests, más 57 ficheros de `android/` y `assets/` |
| Confidence | 7/10 | Una pasada, con las desviaciones de abajo; el APK compila sin firmar (falta la clave del usuario) |

## Tasks Completed

| # | Tarea | Estado |
|---|---|---|
| 0 | Entorno: JDK 21 instalado (con permiso), `CAP_JAVA_HOME`, `android/local.properties`, `CAP_SERVER_URL` | ✅ (clave de firma pendiente del usuario) |
| 1-2 | Capacitor 8 y proyecto Android (minSdk 26, manifest con 5 `READ_*`, firma opcional, icono y splash) | ✅ |
| 3 | `public/privacypolicy.html` | ✅ |
| 4 | `scripts/build-apk.mjs`, `npm run android:apk` / `android:sync` | ✅ |
| 5 | `src/platform/native.ts` | ✅ |
| 6-7 | `healthData.ts`, `activity.ts`, actividad medida en `targets.ts` | ✅ |
| 8-10 | Migración `20261119120000_health_connect.sql`, pgTAP (26 comprobaciones), seed de 7 días | ✅ |
| 11-16 | Perfil y datos, `platform/health.ts`, `healthSync.ts`, `HealthSync`, `HealthPage`, casilla, explicación del objetivo, avisos en el APK, safe-area | ✅ |
| 17 | `e2e/health.spec.ts` | ✅ |
| 18 | `CLAUDE.md` y `README.md` | ✅ |

## Deviations from Plan
- **Manifest**: el plugin declara unos 47 permisos de salud. Se quitaron todos menos los 5 `READ_*` que usa la app. En el manifest fusionado sí están la actividad y el alias de justificación de permisos y el `<queries>` de Health Connect.
- **Ruta con tilde**: AGP rechazaba la ruta del proyecto («Gestión»). Se añadió `android.overridePathCheck=true` en `android/gradle.properties`.
- **Windows**: el script llama a `.\gradlew.bat`.
- **Migración**: el `alter type … add value` funcionó en la misma migración, así que no hizo falta separarla.
- **Fixtures de tests**: ganaron `useHealthActivity: false` y `activity: []`. Cuatro suites mockean `fetchDailyActivity`. El comportamiento que comprueban no cambia.
- **E2E**:
  - La casilla del perfil del usuario 1 se queda marcada al acabar, porque los proyectos claro y oscuro podrían pisarse.
  - En esta máquina, Chromium se cae con varios workers: se ejecuta con `--workers=1` (anotado en `CLAUDE.md`).
  - Los 2 tests de avisos necesitaron una clave VAPID pública de prueba en `.env.local`, que es local e ignorado por git.

## Validation Results

| Comando | Resultado |
|---|---|
| `npm run typecheck` | ✅ (comprobado en la sesión principal) |
| `npm run lint` | ✅ (solo avisos que ya existían) |
| `npm run test:coverage` | ✅ 109 ficheros, 1555 tests (comprobado en la principal); cobertura 97,28 % de líneas |
| `npm run db:reset` / `db:test` / `db:types` | ✅ 13 ficheros, 560 tests pgTAP |
| `npm run build` | ✅ |
| `npm run test:e2e` | ✅ 35 con `--workers=1`; los 2 de avisos, en una pasada aparte |
| `npm run android:apk` | ✅ `BUILD SUCCESSFUL` → `app-release-unsigned.apk` (6 MB), **sin firmar** |

## Capturas
- Carpeta: `C:\Users\usuario\AppData\Local\Temp\claude\540c7632178564ab\57b802b1-7225-49c7-b89d-2d6156501795\scratchpad\shots\` (scratchpad de la subsesión).
- Ficheros: `salud-*`, `perfil-casilla-*` y `objetivo-actividad-*`.
- Modo oscuro a 390 px; modo claro a 412 px (Pixel 7).
- `/impeccable critique` pendiente (paso 4 del flujo).

## Critique y revisión

Revisión de código (`/code-review high`, Opus) y critique de diseño (`/impeccable critique`, Sonnet, sin el detector) del 14-11-2026. Están consolidadas en [capacitor-health-connect-findings.md](capacitor-health-connect-findings.md): 11 de lógica (A1–A11) y 9 de interfaz (D1–D9), todas aplicadas en una subsesión de fixes.

- **A1 (CRITICAL)**: `totalCalories` no admite agregados en el plugin y tumbaba la sincronización entera. Ahora se lee con `readSamples` paginado y cada métrica es independiente (si falla una, se suben las demás).
- **A2**: `bucket: 'day'` son tramos de 24 h fijas. Ahora hay una consulta agregada por día local, de medianoche a medianoche, con un test del cambio de hora.
- **A3**: el % de grasa sale de la última medida que lo tenga (≤ 30 días), así una medida solo con peso no cambia el método del cálculo.
- **A4 y A5**: la medida manual sustituye a la de Health Connect del mismo día, y al corregir una importada su origen pasa a «A mano».
- **A6–A8**: sin escrituras tras desmontar, candado de sincronización, purga siempre llamada y «no cargó» distinto de «sin datos».
- **A9**: migración `20261119130000_health_connect_fixes.sql`.
  - Salta las filas sin datos.
  - No machaca con null un valor que ya había (añadido por la subsesión).
  - pgTAP de 26 a 32 pruebas.
- **A10 y A11**: comentario corregido y `allowBackup="false"`.
- **D1–D9**, pantalla Salud:
  - Estado fijo («Sin conectar», «Conectado», «Faltan permisos») y un solo botón de permisos.
  - «Dejar de sincronizar en este móvil».
  - Enlaces de al menos 44 px y nota del perfil dentro de la tarjeta.
  - Texto web claro.
  - `aria-live` en el resultado.
- **D1–D9**, objetivo y perfil:
  - Desglose del objetivo en líneas.
  - Aviso de pocos días con el recuento y el nivel que se usa.
  - Ayuda del selector de actividad según la casilla.
  - Texto de avisos del APK.

**Versiones de migración**: se renombraron dos veces para no chocar con `master` (`20261115120000_mercadona`) ni con el PR #18 (`20261117120000_mercadona_trgm_threshold`). Quedan `20261119120000_health_connect.sql` y `20261119130000_health_connect_fixes.sql`. En producción la primera está aplicada como `health_connect`. La segunda está aplicada como `health_connect_fixes`.

**Validación tras los fixes**:
- `typecheck`, `lint` (0 errores), `test:coverage` (110 ficheros, 1583 tests, 97,3 %), `db:reset`, `db:test` (566 pruebas), `build` y `android:apk` firmado: todo en verde.
- E2E con `--workers=1`: 5 fallos fuera de Salud. Los revisó la sesión principal:
  - `shopping` pasa al repetirlo.
  - Los 4 de `diets-upload` fallaban porque el contenedor local `supabase_edge_runtime` estaba caído (Exited 255). Tras arrancarlo, pasan.

**Anotado (no se aplica)**:
- La fila «Salud» cuelga de «Sesión» en Más y no muestra estado: se revisará en la 12b.
- La insignia «Health Connect» es ancha.

## Pending
1. ~~Clave de firma~~: hecha; el APK sale firmado (`app-release.apk`). `scripts/build-apk.mjs` pasa a Gradle `ANDROID_HOME` (con la tilde de la ruta no encontraba el SDK).
2. **Producción**: `health_connect` y `health_connect_fixes` aplicadas en Supabase (14-11-2026); falta desplegar en Vercel al fusionar, antes de probar el APK.
3. **Validación manual en el móvil**:
   - Instalación y sesión.
   - Botón atrás.
   - Safe-area en claro y oscuro.
   - Diálogo de permisos con las 5 métricas.
   - RENPHO ES-CS20M: ¿manda el % de grasa? (Open Question del PRD).
   - Reloj: ¿escribe kcal activas o solo totales?
4. ~~Critique y revisión~~: hechas (ver arriba).
5. **Fase 12b**: push nativo con FCM.
