# Hallazgos — Fase 12a: Capacitor + Health Connect

Fuentes: revisión de código (`/code-review high`, Opus) y critique de diseño (`/impeccable critique`, Sonnet, en una sola sesión sin el detector), 14-11-2026. La sesión principal comprobó en el código del plugin (`node_modules/@capgo/capacitor-health/android/.../HealthManager.kt`) los dos primeros puntos:
- `validateAggregation` solo admite `sum` para STEPS, DISTANCE, CALORIES, HYDRATION y DIETARY_ENERGY; `totalCalories` no está.
- `bucket: "day"` es `Duration.ofDays(1)` (`aggregateGroupByDuration`), no un día del calendario.

La migración `20261119120000_health_connect.sql` ya está aplicada en producción: cualquier cambio de esquema va en una migración **nueva** (posterior a todas las de `master`; la última de `master` es `20261116120000`, y la de PR #18 puede añadir otra: usar `2026111812xxxx` o posterior), que también habrá que aplicar en producción.

## Aplicar

### Lógica y datos

| # | Sev. | Archivo | Problema | Arreglo |
|---|---|---|---|---|
| A1 | CRITICAL | `src/platform/health.ts:~193`, `src/lib/healthSync.ts:~42` | `queryAggregated` con `totalCalories` lanza «Unsupported aggregation» y `syncHealth` aborta entero: con los 5 permisos no se sube nada (ni peso). Los tests no lo ven porque simulan el plugin | Leer `totalCalories` con `readSamples` (ascendente, paginando con `limit` y el `endDate` del último) y sumar por `localDay(startDate)`. Además, **el fallo de una métrica no tumba las demás**: cada lectura independiente, se sube lo que se pudo leer, y el resultado indica qué falló. Test: una métrica que falla y las demás se suben |
| A2 | HIGH | `src/platform/health.ts:~197` | `bucket: 'day'` = tramos de 24 h desde `startDate`: tras el cambio de hora cada tramo cae en el día anterior y el último (parcial, hasta ahora) pisa el total de ayer | Para `steps` y `calories`: una llamada a `queryAggregated` por día local, de medianoche a medianoche (`new Date(\`${day}T00:00:00\`)` → siguiente), solo días completos (30 llamadas por métrica, en paralelo con un límite razonable o en serie). Test con la ventana que cruza el 25-10 (cambio de hora) |
| A3 | HIGH | `src/lib/targets.ts:132-148` | Una medida de Health Connect con solo peso (la ES-CS20M puede no mandar la grasa) es la más reciente y el objetivo pasa de Katch-McArdle a Mifflin (cambia la basal) aunque haya un % de grasa de ayer | Peso = el de la medida más reciente; % de grasa = el de la medida más reciente **que lo tenga**, si es de ≤ 30 días antes (constante con nombre). `TargetBreakdown` dice de qué fecha es la grasa si no coincide con la del peso. Tests: peso nuevo sin grasa + grasa de hace 2 días → Katch; grasa de hace 40 días → Mifflin |
| A4 | HIGH | `src/lib/profiles.ts:~262` | Si Health Connect ya escribió ese día, guardar una medida manual da 23505 («Ya hay una medida ese día»): la manual/Tanita no gana como dice la regla | En `saveMeasurement` (alta): ante 23505, buscar la medida de ese día; si su `source` es `health_connect`, actualizarla con los datos del formulario (el grant de UPDATE incluye `source`); si no, el mensaje de siempre. Test |
| A5 | HIGH | `src/pages/profile/MeasurementForm.tsx:~10` | `SOURCE_OPTIONS` incluye `health_connect`: al corregir a mano una medida importada conserva ese origen y la siguiente sincronización deshace la corrección | Quitar `health_connect` de las opciones; al editar una medida `health_connect`, el origen por defecto pasa a `manual`. Test |
| A6 | MEDIUM | `src/health/HealthSync.tsx:~34`, `src/pages/HealthPage.tsx` (`runSync`) | Tras el `await` no comprueba `stopped`: con cierre de sesión o cambio de usuario a mitad escribe `connected:true` del anterior; además pisa el estado local en vez de combinarlo, y puede solaparse con la sincronización de `HealthPage` | `if (stopped) return` antes de escribir; `writeHealthLocal({ ...readHealthLocal(), last })` (sin tocar `connected`); un candado de módulo en `healthSync.ts` para que dos sincronizaciones no corran a la vez (la segunda espera o devuelve la en curso). Tests |
| A7 | MEDIUM | `src/lib/healthSync.ts:~58` | `sync_daily_activity` (que purga > 90 días) solo se llama si hay filas | Llamarla siempre que haya algún permiso de actividad, aunque sea con `[]` |
| A8 | MEDIUM | `src/lib/targets.ts:~149` + `today.ts`, `shoppingWeek.ts`, `ProfilePage`, `MorePage` | Un fallo de `fetchDailyActivity` se convierte en `[]` en silencio y el texto dice «sin datos suficientes» | Distinguir «no cargó» de «no hay datos»: `activity: DailyActivity[] | null`; con `null`, `DailyTarget.activity.source = 'unavailable'` y el texto «No se ha podido cargar tu actividad: se usa el nivel …». Tests |
| A9 | LOW | `supabase/migrations/…` (nueva) o RPC | Filas de `daily_activity` con los tres valores a null cuentan como día con dato | En la migración nueva: `sync_daily_activity` salta las filas con los tres null (y `activityWindow` las ignora, en cliente). Test pgTAP |
| A10 | LOW | `src/lib/healthData.ts:19` | El comentario cita `20261115120000` | Poner `20261119120000` |
| A11 | LOW | `android/app/src/main/AndroidManifest.xml:4` | `allowBackup="true"` copia a Google el localStorage del WebView (sesión) | `android:allowBackup="false"` |

### Interfaz (critique)

| # | Sev. | Pantalla | Problema | Arreglo |
|---|---|---|---|---|
| D1 | MEDIUM | Salud (partial/connected) | «Conectado» con check aunque falten permisos; no dice qué se pierde. Dos botones casi iguales («Revisar permisos» y «Permisos de Health Connect») | Estado fijo con icono `HeartPulse` arriba de la tarjeta: «Sin conectar» / «Conectado» / «Faltan permisos». En partial: qué se pierde («Sin kcal activas no se usa tu actividad real») y un solo botón «Conceder permisos». «Permisos de Health Connect» solo en connected |
| D2 | MEDIUM | Salud (connected/partial) | No hay forma de dejar de sincronizar | Acción «Dejar de sincronizar en este móvil» (`connected:false`) + nota de que los permisos se quitan en Health Connect |
| D3 | MEDIUM | Salud (todos) | «Política de privacidad» mide 16 px; la nota de cómo hacer que cuente en el objetivo está fuera de la tarjeta, en pequeño, y cita mal la casilla | Enlaces secundarios como `LinkRow` (≥ 44 px). Nota dentro de la tarjeta: «Para que cuente en tu objetivo, activa «Usar mi actividad real (Health Connect)» en tu perfil» + botón outline «Ir a mi perfil» |
| D4 | MEDIUM | Salud (web) | Callejón sin salida: no distingue navegador/PWA de la app de Android | Texto: «Esto funciona en la app de Android (icono «Dieta y Stock» instalado desde el APK), no en el navegador ni en la versión instalada desde Chrome. Allí trae el peso y la actividad solos.» |
| D5 | MEDIUM | Objetivo diario | La fórmula en una frase rompe en 4 líneas y la precedencia del ajuste es ambigua; el «−» se separa del 15 | Pasos en líneas: «Basal 1.790 kcal × 1,2 = 2.148» · «+ 450 kcal de actividad (media de 6 días) = 2.598» · «−15 % objetivo = 2.208 kcal», con espacio duro en «−15 %» y `tabular-nums`. Mismo formato para la rama de nivel fijo |
| D6 | MEDIUM | Objetivo diario (insuficiente) | No dice cuántos días hay ni cuántos faltan ni qué nivel se usa | «Solo 2 de los últimos 7 días tienen actividad (hacen falta 4): se usa tu nivel «Ligero».» con enlace a Salud (`DailyTarget.activity` `insufficient` gana `days`) |
| D7 | LOW | Perfil | Con la casilla marcada, la ayuda del selector «Actividad» no cambia | Ayuda con la casilla marcada: «Se usa mientras falten datos de actividad.» |
| D8 | LOW | Salud | «Sincronizando…» repetido; resumen sin `aria-live`; textos con jerga («Solo lectura») | Solo en el botón; resultado en `aria-live="polite"`: «Última vez: hoy, 09:41. Traídas 2 medidas y 7 días de actividad.»; prompt: «La app solo lee estos datos: no escribe nada en Health Connect.» y botón «Conectar» |
| D9 | LOW | Avisos en el APK | Texto confuso con dos apps | «Los avisos llegan por la versión que instalas desde Chrome. Ábrela y actívalos en Más › Avisos.» |

## Anotar (no se aplica en esta fase)

- Más › la fila «Salud» cuelga de «Sesión» y no muestra estado (renombrar la sección o mover Salud y Avisos a «Este móvil»): se revisará con la fase 12b, que toca Avisos.
- La insignia «Health Connect» en la lista de medidas es la más ancha y las filas sin % quedan desiguales: menor.
- Critique hecha sin `impeccable detect` ni sub-agentes (crítica degradada).
- La base local de la critique tiene aplicada a mano la migración 12a (`docker exec psql`): el `db:reset` de la subsesión de fixes la deja limpia.
