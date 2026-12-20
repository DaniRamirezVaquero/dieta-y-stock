<p align="center">
  <img src="assets/brand/taper-icono.svg" alt="Icono de Táper" width="96" />
</p>

<h1 align="center">Táper</h1>

<p align="center">
  Plan de comidas y despensa compartida de una casa: qué toca comer hoy, cuánto le toca a cada
  persona, qué hay en casa y qué falta comprar.
</p>

<p align="center">
  <img src="docs/assets/producto.gif" alt="Recorrido por las pantallas de Táper" width="320" />
</p>

<p align="center">
  <img src="docs/assets/producto-hoy.png" alt="Qué toca comer hoy" width="270" />
  <img src="docs/assets/producto-plan.png" alt="La semana, repartida" width="270" />
  <img src="docs/assets/producto-compra.png" alt="La compra se hace sola" width="270" />
</p>

<p align="center">
  <img src="docs/assets/producto-stock.png" alt="Despensa bajo control" width="270" />
  <img src="docs/assets/producto-progreso.png" alt="Progreso que se ve" width="270" />
  <img src="docs/assets/producto-hoy-oscuro.png" alt="También de noche, tema oscuro" width="270" />
</p>

<p align="center"><em>Capturas con datos de ejemplo, generadas con <code>scripts/capturas-readme.mjs</code>.</em></p>

## Qué hace

- **Dieta y plan semanal**: se importa la dieta (con ayuda de IA o a mano) y la app reparte las
  comidas por la semana, con opciones por comida y elección distinta para cada persona si hace falta.
- **Macros por persona**: cada persona tiene su perfil y su objetivo; las cantidades de cada plato
  se calculan para que cada uno llegue a sus kcal y macros, y se confirma lo comido comida a comida.
- **Despensa compartida**: stock por ubicación (despensa, nevera, congelador), envases abiertos,
  paquetes de carnicería etiquetados por comida y avisos de descongelar.
- **Compra automática**: la lista sale del plan de la semana menos lo que ya hay en casa, agrupada
  por tienda; al guardar la compra, el stock se actualiza solo. También lee tickets.
- **Avisos**: descongelar la noche anterior, cocinar, lo que falta para mañana, el batido y las
  comidas que se confirman solas, por Web Push y en Android.
- **Progreso**: peso, medidas y fotos de revisión por persona, con tendencia y ritmo.
- **MCP**: un servidor MCP propio permite consultar el plan, el stock y la compra, y registrar
  comidas, desde un asistente de IA (ver [`docs/mcp.md`](docs/mcp.md)).

El producto y las decisiones tomadas están en [`docs/producto.md`](docs/producto.md).

## Stack

- **Web/PWA**: React 19 + TypeScript + Vite, Tailwind CSS v4 y shadcn/ui. Se despliega en Vercel.
- **Backend**: Supabase (Postgres con RLS, Auth, Storage y Edge Functions). Las reglas de negocio
  viven en la base de datos y en `src/lib/`, con tests unitarios, pgTAP y E2E (Playwright).
- **Android**: Capacitor envuelve la web en un APK y lee peso y actividad de Health Connect.

## Correr en local

Requisitos: Node 22 y, para la base de datos local, Docker (Supabase CLI).

```bash
npm ci
cp .env.example .env.local   # rellena URL y anon key de tu proyecto Supabase
npm run db:start             # Supabase local con migraciones y datos de demo
npm run dev
```

Comprobaciones: `npm run typecheck`, `npm run lint`, `npm run test`, `npm run db:test` (pgTAP) y
`npm run test:e2e`.

> La anon key de Supabase y la clave pública VAPID son **públicas por diseño**: viajan en el
> cliente y no dan acceso por sí solas. La seguridad la dan las políticas RLS de la base de datos
> y las claves privadas, que nunca están en este repo.

### App de Android

El APK envuelve la web desplegada con Capacitor y lee peso, % de grasa y actividad de Health Connect.

1. **Requisitos**: JDK 21 (su ruta va en la variable `CAP_JAVA_HOME`, sin tocar el `JAVA_HOME` del
   sistema), Android SDK (compileSdk 36) y `android/local.properties` con `sdk.dir=...`.
2. **URL**: en `.env.local`, `CAP_SERVER_URL=https://<proyecto>.vercel.app` (sin barra final).
3. **Clave de firma** (una vez; no se guarda en el repo): genera tu keystore fuera del repo y crea
   `android/keystore.properties` apuntando a él. Sin ese fichero el APK sale sin firmar.
4. **Compilar**: `npm run android:apk` → `android/app/build/outputs/apk/release/app-release.apk`.
5. **Instalar**: copia el APK al móvil o `adb install -r ...`. En la app: Más › Salud ›
   «Conectar con Health Connect».

El APK solo se rehace si cambia algo nativo; los cambios de la web llegan con cada despliegue.

## Estructura del repo

| Carpeta | Qué hay |
|---|---|
| `src/` | La app: pantallas en `src/pages/`, lógica y acceso a datos en `src/lib/`, servidor MCP en `src/mcp/` |
| `supabase/` | Migraciones, Edge Functions, tests pgTAP y datos de demo (`seed.sql`) |
| `e2e/` | Tests de extremo a extremo con Playwright |
| `docs/` | Producto y decisiones (`producto.md`), MCP (`mcp.md`) y notas |
| `android/` | Proyecto Capacitor de Android |
| `scripts/` | Utilidades: migraciones, marca, capturas de este README |

El trabajo pendiente vive en las *issues* de GitHub, con etiquetas de tipo y carril.

## Proyecto personal

Táper es un proyecto personal, hecho para una casa concreta. El repo es público, pero **no se
aceptan contribuciones externas** y el código se publica **sin licencia: todos los derechos
reservados**. Se puede mirar; no se puede reutilizar.
