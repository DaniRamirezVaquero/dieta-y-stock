<p align="center">
  <img src="docs/assets/hero.png" alt="Táper: la dieta, la compra y la despensa, en orden" width="100%" />
</p>

<p align="center">
  <strong>El plan de comidas y la despensa compartida de una casa.</strong><br>
  Qué toca comer hoy, cuánto le toca a cada persona, qué hay en casa y qué falta comprar.<br>
  Sin hacer cuentas, sin discutir el menú y sin comprar dos veces lo mismo.
</p>

<p align="center">
  <img src="docs/assets/hero-animado.webp" alt="Las pantallas de Táper abriéndose en abanico" width="760" />
</p>

## Qué hace

### Hoy: qué toca comer, y cuánto le toca a cada uno

![Pantalla de hoy con los macros de cada persona](docs/assets/seccion-hoy.png)

Cada persona tiene su perfil y su objetivo. Las cantidades de cada plato se calculan para que
cada uno llegue a sus kcal y sus macros, y lo comido se confirma comida a comida: lo de casa,
lo de fuera y los extras, todo suma en el día.

### Plan semanal: la semana, repartida sin discusiones

![Plan semanal con opciones por comida](docs/assets/seccion-plan.png)

La dieta entra como venga: el PDF que te manda tu nutricionista, una foto, un texto pegado o
creada a mano en la app. La IA la lee y la convierte en plan —comidas, opciones y cantidades—,
tú revisas el borrador y la app reparte la semana. Cada uno puede elegir su opción sin cocinar
dos veces, y el plan sabe qué hay en casa y qué no.

### Compra: la lista sale sola

![Lista de la compra generada desde el plan menos el stock](docs/assets/seccion-compra.png)

Plan de la semana menos lo que ya hay en casa: esa es la lista, agrupada por tienda y con las
cantidades ya calculadas. Al guardar la compra, el stock se actualiza solo. También lee
tickets para dar de alta lo comprado sin teclearlo.

### Despensa: ¿tengo…? Respondido en un vistazo

![Stock por ubicación: despensa, nevera y congelador](docs/assets/seccion-stock.png)

Stock por ubicación —despensa, nevera y congelador—, envases abiertos con su fecha y paquetes
de carnicería etiquetados por comida. Si algo hay que descongelarlo, te enteras la noche
anterior, no a la hora de cenar.

### Avisos: antes de que sea un problema

![Avisos de descongelar, de lo que falta mañana y del batido](docs/assets/seccion-avisos.png)

Descongelar a tiempo, lo que falta para mañana, el batido, las comidas que se confirman solas…
Los avisos llegan por Web Push y en Android, y solo cuando hay algo que hacer.

### Progreso: la tendencia, no el peso de un día suelto

![Gráfica de tendencia de peso por persona](docs/assets/seccion-progreso.png)

Peso, medidas y fotos de revisión por persona, con el ritmo real frente al objetivo y la
próxima revisión a la vista. El peso de un día varía por agua y sal; la línea es la que manda.

### Asistente: pregúntale a tu IA

![Conversación con el asistente sobre la cena y el stock](docs/assets/seccion-mcp.png)

Táper habla MCP: tu asistente de IA puede consultar el plan, el stock y la compra, y registrar
comidas cuando se lo pides —«apunta que hoy comí fuera»— con los macros estimados. El detalle
está en [`docs/mcp.md`](docs/mcp.md).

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

Las funciones de IA (importar la dieta, leer tickets, estimar macros) usan la API de Google
Gemini: hace falta una clave propia de [Google AI Studio](https://aistudio.google.com/apikey)
en el secreto `GEMINI_API_KEY` de las Edge Functions de Supabase —nunca en el cliente—. Sin
ella, la app funciona igual creando la dieta a mano; solo se apagan esas lecturas automáticas.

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
