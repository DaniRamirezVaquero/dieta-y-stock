---
paths:
  - "src/routes/appUpdate*"
  - "android/**"
  - "capacitor.config.*"
  - "scripts/build-apk.mjs"
  - "src/platform/**"
  - "src/health/**"
  - "src/lib/health*"
  - "src/lib/activity*"
  - "src/lib/targets*"
  - "src/pages/Health*"
  - "src/pages/profile/**"
  - "public/privacypolicy.html"
  - "supabase/migrations/*{health_connect,activity}*.sql"
  - "supabase/tests/health*"
---

# APK de Android y Health Connect (fase 12a)

- Capacitor + Health Connect (fase 12a): el APK de Android (`android/`, appId `es.dietaystock.app`, fijo: cambiarlo obliga a reinstalar y pierde los permisos) abre la web de Vercel (`server.url` = `CAP_SERVER_URL` de `.env.local`, ver `.env.example`), así que cada despliegue llega sin reinstalar: solo se rehace si cambia lo nativo (plugins, permisos, icono). `npm run android:apk` hace build web + `cap sync` + `gradlew assembleRelease` (`scripts/build-apk.mjs`); necesita JDK 21 en `CAP_JAVA_HOME` (solo se pasa a Gradle, no se toca el `JAVA_HOME` global), `android/local.properties` (`sdk.dir`, ignorado) y, para firmar, `android/keystore.properties` + la clave en `C:\Users\usuario\.secrets\` (nunca en el repo; `*.jks`, `*.keystore` y `keystore.properties` están en `.gitignore`). `android/gradle.properties` lleva `android.overridePathCheck=true` porque la ruta del proyecto tiene tilde. El manifest deja solo los 5 `READ_*` de Health Connect (peso, grasa, pasos, kcal activas y totales) y quita con `tools:node="remove"` lo demás que declara el plugin (escritura incluida); la justificación de permisos la aporta el plugin y la política está en `public/privacypolicy.html`. `src/platform/health.ts` es la única puerta al plugin (import dinámico, nunca lanza) y `src/platform/native.ts` detecta el APK y el botón atrás; `src/lib/healthData.ts` es la lógica pura (muestras → medidas/actividad por día) y `src/lib/healthSync.ts` la orquesta; `src/health/HealthSync.tsx` (en `AppLayout`) sincroniza al abrir y al volver (≥ 10 min) solo si la persona conectó Health Connect en `/mas/salud` (estado local por móvil y usuario). Solo escriben las RPC `import_health_measurements` y `sync_daily_activity` (`security invoker`, siempre `auth.uid()`: cada móvil trae lo de su dueño; la medida manual o de báscula del mismo día gana a la de `health_connect`, y se purga la actividad de más de 90 días); `measurement_source` tiene `health_connect` y `daily_activity` es personal (`can_edit_person`). Actividad: con `use_health_activity` en el perfil, gasto = basal × 1,1 (`MEASURED_REST_FACTOR`, solo la digestión: el 1,2 sedentario contaba dos veces el movimiento) + media de kcal activas de la ventana de 14 días (`activityWindow` en `src/lib/activity.ts`; ≥ 5 días, si no el nivel; sin kcal activas se derivan de las totales − basal); sin esa casilla `targetFor` da lo mismo que antes. Antes de probar el APK contra producción hay que aplicar la migración `20261119120000_health_connect.sql` en Supabase (`apply_migration`) y desplegar en Vercel. El E2E de Playwright puede romper el Chromium si corren varios workers a la vez: `npx playwright test --workers=1`.
- Solo vertical (fase 44 B): `orientation: 'portrait'` en el manifiesto de la PWA (`vite.config.ts`) y `android:screenOrientation="portrait"` en `MainActivity`. Lo del APK es nativo: hay que recompilar (`npm run android:apk`) y reinstalar; la PWA instalada lo coge sola cuando Chrome actualiza el manifiesto.
- Imprimir desde el APK (fase 56): la WebView no implementa `window.print()`, así que hay un plugin propio, `PagePrintPlugin.java` (`PagePrint`, registrado en `MainActivity` **antes** de `super.onCreate`), que pasa `createPrintDocumentAdapter` a `PrintManager` con A4: usa el mismo CSS `@media print` que el navegador. Su única puerta es `src/platform/print.ts`: `printSupport()` da `browser`, `native` u `outdated` (APK sin el plugin, según `Capacitor.isPluginAvailable`; la pantalla desactiva el botón y pide actualizar) y `printPage(nombre)` no lanza nunca. Un plugin propio va así, en `android/app/src/main/java/es/dietaystock/app/`; `cap sync` no lo registra solo. Despliegue: fusionar (Vercel) y recompilar y reinstalar el APK.
- Marca (mejora 57): nombre «Táper», `appId` sin cambiar. Los iconos y el arranque del APK (adaptativo con `values-night`, capa monocroma, `drawable/splash.xml`) salen de `npm run generate-brand-assets`; cambiarlos obliga a rehacer y reinstalar el APK.

## Versiones nuevas

- `routes/appUpdate.ts`: busca versión al volver a la app y recarga cuando el service worker nuevo toma el control (enseguida si no se ha tocado nada; si no, al pasar a una pestaña principal). Sin esto, el APK y la PWA seguían con la versión guardada hasta una apertura posterior.
