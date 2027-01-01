---
name: Táper
description: Plan de comidas y despensa compartida de una casa; estilo «Táper» con paleta «Huerta».
colors:
  background: "#F3F5EF"
  surface: "#FFFFFF"
  surface-tint: "#E6ECE2"
  ink: "#17211B"
  ink-muted: "#4C5A50"
  line: "#D3DBCF"
  field-border: "#7E8A80"
  albahaca: "#2F6B4F"
  on-albahaca: "#FFFFFF"
  calabaza: "#A9560F"
  calabaza-soft: "#FBEBD9"
  calabaza-ink: "#7A3D08"
  person-1: "#2F6B4F"
  person-2: "#8A3F6B"
  destructive: "#B42318"
  on-destructive: "#FFFFFF"
  background-dark: "#0F1411"
  surface-dark: "#18201B"
  surface-tint-dark: "#222C26"
  ink-dark: "#E8EEE9"
  ink-muted-dark: "#A3B2A8"
  line-dark: "#2E3A33"
  field-border-dark: "#6A7B70"
  albahaca-dark: "#7CC79C"
  on-albahaca-dark: "#0B1A12"
  calabaza-dark: "#F2A65A"
  calabaza-soft-dark: "#3A2A18"
  calabaza-ink-dark: "#F7C189"
  person-1-dark: "#7CC79C"
  person-2-dark: "#E39BC6"
  destructive-dark: "#FF8A7A"
  on-destructive-dark: "#2A0B07"
typography:
  display:
    fontFamily: "Figtree, system-ui, sans-serif"
    fontSize: "26px"
    fontWeight: 750
    lineHeight: 1.1
    letterSpacing: "-0.02em"
  title:
    fontFamily: "Figtree, system-ui, sans-serif"
    fontSize: "19px"
    fontWeight: 700
    lineHeight: 1.2
    letterSpacing: "-0.01em"
  section:
    fontFamily: "Figtree, system-ui, sans-serif"
    fontSize: "16px"
    fontWeight: 700
    lineHeight: 1.3
  body:
    fontFamily: "Figtree, system-ui, sans-serif"
    fontSize: "15px"
    fontWeight: 400
    lineHeight: 1.45
  label:
    fontFamily: "Figtree, system-ui, sans-serif"
    fontSize: "12.5px"
    fontWeight: 650
    lineHeight: 1.3
  notice:
    fontFamily: "Figtree, system-ui, sans-serif"
    fontSize: "13.5px"
    fontWeight: 400
    lineHeight: 1.4
  nav:
    fontFamily: "Figtree, system-ui, sans-serif"
    fontSize: "11px"
    fontWeight: 600
    lineHeight: 1.2
  badge:
    fontFamily: "Figtree, system-ui, sans-serif"
    fontSize: "11.5px"
    fontWeight: 650
    lineHeight: 1.2
  quantity:
    fontFamily: "Figtree, system-ui, sans-serif"
    fontSize: "21px"
    fontWeight: 750
    lineHeight: 1.1
    letterSpacing: "-0.02em"
    fontFeature: "\"tnum\" 1"
rounded:
  check: "7px"
  inner: "14px"
  control: "16px"
  card: "20px"
  sheet: "24px"
  pill: "999px"
spacing:
  xs: "4px"
  sm: "8px"
  md: "12px"
  lg: "16px"
  xl: "24px"
components:
  button-primary:
    backgroundColor: "{colors.albahaca}"
    textColor: "{colors.on-albahaca}"
    rounded: "{rounded.control}"
    height: "44px"
    padding: "0 16px"
  card:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink}"
    rounded: "{rounded.card}"
    padding: "14px"
  person-panel:
    backgroundColor: "{colors.surface-tint}"
    rounded: "{rounded.inner}"
    padding: "10px"
  badge:
    backgroundColor: "{colors.surface-tint}"
    textColor: "{colors.ink}"
    rounded: "{rounded.pill}"
    padding: "2px 8px"
  badge-warning:
    backgroundColor: "{colors.calabaza-soft}"
    textColor: "{colors.calabaza-ink}"
    rounded: "{rounded.pill}"
    padding: "2px 8px"
  alert-warning:
    backgroundColor: "{colors.calabaza-soft}"
    textColor: "{colors.calabaza}"
    rounded: "{rounded.pill}"
    width: "36px"
    height: "36px"
  segmented:
    backgroundColor: "{colors.surface-tint}"
    rounded: "{rounded.control}"
    padding: "4px"
  nav-bar:
    backgroundColor: "{colors.surface}"
    rounded: "{rounded.sheet}"
    padding: "6px"
  nav-item-active:
    backgroundColor: "{colors.surface-tint}"
    textColor: "{colors.ink}"
    rounded: "{rounded.pill}"
    width: "52px"
    height: "28px"
---

# Design System: Táper

## Overview

**Creative North Star: "La nevera ordenada"**

Cada cosa está en su táper, etiquetada y a mano. La interfaz agrupa la información en superficies suaves y redondeadas, como recipientes. Cada recipiente contiene una sola cosa: una comida, un envase o un producto de la lista. Fuera de ellos no queda nada suelto. El verde albahaca hace de marca y de acción, y la calabaza solo aparece cuando algo pide atención: descongelar, un envase abierto o un aviso. Es una herramienta de uso diario, con las manos ocupadas en la cocina o en el súper. La amabilidad viene de las formas y de la voz, no de la decoración.

La densidad es media. Caben dos personas en cada comida, cada una a todo el ancho, y los controles nunca se aprietan. La jerarquía sale del tamaño, del peso y del recipiente; nunca de líneas de colores ni de degradados. El modo oscuro se diseña a la vez que el claro y la app sigue el ajuste del sistema.

**Key Characteristics:**
- Recipientes redondeados (20 px) con sombra corta y suave; los paneles internos son tintados (14 px).
- Una sola familia tipográfica (Figtree) y cantidades en cifras tabulares grandes.
- Verde para la marca y la acción, calabaza solo para los avisos y un color propio por persona.
- Barra de navegación inferior flotante, con píldora en la pestaña activa.
- Texto, siempre: el color nunca es la única señal.

**Referencia visual aprobada:** `docs/diseno/propuestas-estilo.html`, propuesta «Táper» con la paleta «Huerta». Si este documento y el mockup discrepan, manda este documento.

## Personalidad

**Ordenada, cercana y rotunda.**

*Una nevera bien ordenada con notas a mano: cada cosa en su táper, las cifras que importan bien grandes y nada que haya que descifrar.*

- **Ordenada:** cada cosa vive en su recipiente y en su sitio; las cifras se alinean y la jerarquía se ve de un vistazo.
- **Cercana:** tuteo, formas redondas y verde de huerta; nunca suena a hoja de cálculo ni a panel de administración.
- **Rotunda:** en cada pantalla hay un protagonista claro (los gramos, las kcal, la acción que toca) y lo demás se queda en segundo plano. Un estado terminado se ve terminado.

## Pantallas de referencia (aprobadas el 04-12-2026)

Usuario 1 ha aprobado la estética actual. Estas capturas son el modelo de cualquier pantalla nueva o rediseñada: una pantalla nueva debe parecer de la misma familia sin repetir sus defectos.

| Pantalla | Claro | Oscuro | Qué fija |
|---|---|---|---|
| **Compra** | [compra-claro](docs/design/referencia/compra-claro.png) | [compra-oscuro](docs/design/referencia/compra-oscuro.png) | Filas de lista: check a la izquierda, nombre, cantidad grande tabular con unidad pequeña y acciones de icono de 44 px; grupos plegables por tienda con icono y recuento. |
| **Hoy** | [hoy-claro](docs/design/referencia/hoy-claro.png) | [hoy-oscuro](docs/design/referencia/hoy-oscuro.png) | Comida de «Ahora» con anillo, panel por persona con los gramos como protagonistas, aviso flotante de pendientes y barra inferior. |
| **Patrones aprobados** | [patrones-claro](docs/design/referencia/patrones-claro.png) | [patrones-oscuro](docs/design/referencia/patrones-oscuro.png) | Boceto aprobado (aún sin implementar) de Confirmar comida, la comida confirmada en «Hoy», el objetivo diario y las medidas del perfil. Ver «Patrones aprobados» en Components. |

Si este documento y una captura discrepan, manda este documento; si una captura y la app discrepan, se corrige la app.

## Colors

Una paleta de huerta: fondos verde-hueso, tinta verde muy oscura, albahaca como voz de la marca y calabaza como señal.

### Primary
- **Albahaca** (`albahaca` / `albahaca-dark`): botón principal, estado activo, foco, check marcado, borde de la comida que toca ahora y color de marca. En oscuro se aclara para mantener el contraste.

### Secondary
- **Calabaza** (`calabaza`, `calabaza-soft`, `calabaza-ink` y sus variantes `-dark`): solo avisos. Los fondos de los avisos y de las etiquetas de advertencia usan `calabaza-soft` con texto en `calabaza-ink`.

### Tertiary
- **Color por persona** (`person-1` para usuario 1, `person-2` para su pareja, con sus variantes `-dark`): punto junto al nombre, nombre en el panel de cada persona y leyenda del día. Siempre va acompañado del nombre.
- **Error** (`destructive` / `destructive-dark`): errores y acciones destructivas. No aparece en el mockup; se añade para cubrir el rol `destructive` de shadcn.

### Neutral
- **Hueso de huerta** (`background`): fondo de pantalla.
- **Blanco táper** (`surface`): recipientes como las tarjetas, las filas, la barra de navegación y los botones de icono.
- **Verde lavado** (`surface-tint`): paneles por persona, segmentado, etiquetas neutras y miniaturas.
- **Tinta de huerta** (`ink`) y **tinta apagada** (`ink-muted`): texto principal y secundario. `ink-muted` mantiene un contraste ≥ 6,6:1 sobre el fondo y sobre las superficies.
- **Línea** (`line`): bordes de los campos y separadores. En modo claro las tarjetas no llevan borde, porque las define la sombra.

### Mapeo a shadcn (`src/index.css`)
| Variable shadcn | Claro | Oscuro |
|---|---|---|
| `--background` | `background` | `background-dark` |
| `--foreground` | `ink` | `ink-dark` |
| `--card`, `--popover` | `surface` | `surface-dark` |
| `--card-foreground`, `--popover-foreground` | `ink` | `ink-dark` |
| `--primary` / `--primary-foreground` | `albahaca` / `on-albahaca` | `albahaca-dark` / `on-albahaca-dark` |
| `--secondary`, `--muted`, `--accent` | `surface-tint` | `surface-tint-dark` |
| `--secondary-foreground`, `--accent-foreground` | `ink` | `ink-dark` |
| `--muted-foreground` | `ink-muted` | `ink-muted-dark` |
| `--border`, `--input` | `line` | `line-dark` |
| `--ring` | `albahaca` | `albahaca-dark` |
| `--destructive` | `destructive` | `destructive-dark` |

Están definidas como variables propias `--warning`, `--warning-soft`, `--warning-foreground`, `--person-1`, `--person-2` y `--scrim` (el velo de las hojas: `rgb(16 24 20 / 0.45)` en claro, `rgb(0 0 0 / 0.62)` en oscuro), y expuestas en `@theme inline`, así que existen como clases de Tailwind (`bg-warning-soft`, `text-person-2`…). El modo oscuro sigue a `prefers-color-scheme`: los valores oscuros van en `@media (prefers-color-scheme: dark)` y la variante `dark:` de Tailwind usa esa misma media query. Los radios (`rounded-card`, `rounded-inner`, `rounded-control`, `rounded-sheet`, `rounded-check`) y las sombras (`shadow-recipiente`, `shadow-ahora`, `shadow-flotante`, `shadow-elegido`) existen como utilidades.

### Named Rules
**The Calabaza Rule.** La calabaza solo significa «atención». Nunca se usa como decoración, como marca ni para un botón primario.

**The Name-Beside-Color Rule.** El color de una persona siempre va acompañado de su nombre o de su inicial. Ninguna cantidad se atribuye solo por color.

**The Contrast Floor Rule.** Todo texto llega a 4,5:1 en claro y en oscuro. Los pares de este documento ya están medidos (el mínimo es 6,3:1); un color nuevo se mide antes de usarlo.

**The 60-30-10 Rule.** El peso visual de una pantalla se reparte en torno a un 60 % de neutros de fondo y tinta, un 30 % de recipientes y paneles (`surface`, `surface-tint`) y, como techo, un 10 % de saturados sumando albahaca, calabaza, color por persona y error. Es una guía, no una medición de píxeles, y el 10 % no hay que llenarlo.

**The Three Accents Rule.** Como mucho tres acentos protagonistas por pantalla (rellenos o bloques saturados que se ven de un vistazo), y manda la acción principal. Si sobran, los secundarios bajan a tintado (`calabaza-soft`, `surface-tint`, color de persona al 15 %) o a texto con nombre, sin perder su significado. `person-1` y la albahaca son el mismo tono y cuentan como uno.

**The Blur Test.** En la revisión visual (390 px, claro y oscuro), con la pantalla desenfocada o entornando los ojos deben leerse tres cosas: fondo, recipientes y un acento. Si parece confeti, sobra un acento.

**The Tinted Gray Rule.** Todo neutro nuevo se tiñe del verde de «Huerta»; nunca un gris puro.

## Typography

**Display Font:** Figtree (con system-ui, sans-serif)
**Body Font:** Figtree

**Character:** una geométrica humanista, redonda y legible, que acompaña a los recipientes sin hacerse notar. La personalidad viene del peso (700–750 en títulos y cantidades), no de una segunda familia. Se carga con `@fontsource-variable/figtree` y sustituye a Geist.

### Hierarchy
- **Display** (750, 26px, 1.1): título de pantalla («Viernes 31», «Stock», «Compra»).
- **Title** (700, 19px, 1.2): nombre del plato en una comida.
- **Section** (700, 16px, 1.3): grupos dentro de una pantalla («Envases abiertos», «Frutería»).
- **Body** (400, 15px, 1.45): texto corriente y nombres de producto (14,5px, 650 en las filas).
- **Label** (650, 12.5px): nombre de persona, hora de la comida, etiquetas y la leyenda. El texto secundario usa 12–13px en `ink-muted`.
- **Quantity** (750, 21px, cifras tabulares): gramos y unidades. La unidad va pegada y más pequeña (12px, 600): «165<small>g</small>».

### Named Rules
**The Tabular Quantity Rule.** Toda cifra que se compara (gramos, kcal, raciones, unidades) usa `font-variant-numeric: tabular-nums`.

**The No-Eyebrow Rule.** No hay etiquetas pequeñas encima de los títulos; el título se sostiene solo y el contexto va debajo, en `ink-muted`.

## Layout

La app está pensada para móvil vertical (360–430 px) en una sola columna, con márgenes laterales de 16px y `min-h-dvh`. El contenido tiene un margen inferior que libera la barra de navegación flotante (≈ 96px) y respeta `env(safe-area-inset-bottom)`.

- Ritmo de espaciado 4/8: 4, 8, 12, 16 y 24px. Dentro de un recipiente se usa 8–12px; entre recipientes, 8–12px; antes de un título de sección, 18px y después 8px (siempre más espacio encima que debajo).
- En las tarjetas de comida de «Hoy», los paneles de las dos personas van **uno debajo del otro**, a todo el ancho y con 8px de separación: en dos columnas, los nombres largos quedaban apretados.
- Cabecera de pantalla: título y subtítulo a la izquierda, una acción de icono de 44px a la derecha. En la pantalla de una persona (`/mas/perfil/:userId`) el título es su nombre con un punto de su color delante (`PageHeader person`) y sin subtítulo.
- En tablet o escritorio, el contenido se limita a 560px de ancho y se centra. No hay un diseño específico de escritorio. **Única excepción: la vista del nutricionista** (`/lector`, fase 59), que se mira sobre todo en tablet horizontal y tiene una composición propia por tamaño (móvil < 720, tablet vertical < 1000, tablet horizontal < 1360, escritorio), con los mismos tokens; nunca el móvil reordenado.

## Elevation & Depth

La profundidad es corta y suave: los recipientes flotan apenas sobre el fondo hueso. En modo claro las tarjetas se separan con sombra y sin borde. En oscuro la sombra apenas se ve, así que la separación la hace el salto de tono entre `background-dark` y `surface-dark`.

### Shadow Vocabulary
- **Recipiente** (`box-shadow: 0 2px 8px -2px rgba(16,24,20,.10), 0 1px 2px rgba(16,24,20,.06)`): tarjetas, filas de stock y filas de la lista.
- **Ahora** (`box-shadow: 0 0 0 2px var(--primary), 0 6px 16px -6px rgba(16,24,20,.18)`): la comida que toca ahora. Es la única tarjeta con anillo.
- **Flotante** (`box-shadow: 0 6px 18px -6px rgba(0,0,0,.25)`): barra de navegación inferior, avisos flotantes y la línea fija de avisos de «Hoy».
- **Elemento elegido** (`box-shadow: 0 1px 3px rgba(0,0,0,.12)`): segmento activo del control segmentado.

### Named Rules
**The One Ring Rule.** En cada pantalla, como mucho un recipiente lleva el anillo de «Ahora». Si todo destaca, nada destaca.

## Shapes

Las esquinas son generosas y van de fuera hacia dentro: la barra flotante usa 24px, los recipientes 20px, los botones y el segmentado 16px, los paneles internos y las miniaturas 12–14px, y los checks 7px. Las etiquetas y la pestaña activa son píldoras. No hay esquinas rectas ni formas recortadas. Los iconos son de Lucide (el paquete del proyecto), con trazo de 1,9px y 20px; a 13–16px dentro de etiquetas y del segmentado.

## Components

### Buttons
- **Shape:** esquinas suaves (16px), altura mínima de 44px.
- **Primary:** fondo albahaca con texto `on-albahaca`, peso 650, a 14px. Puede llevar un icono a la izquierda. Solo hay uno por recipiente («Hemos comido esto»).
- **Icon button:** 44×44px, fondo `surface`, borde de 1px en `line` y `aria-label` obligatorio.
- **Hover / Focus / Active:** anillo de foco de 2px en albahaca con 2px de separación. Al pulsar, ligera reducción de escala (0,97–0,98) o de opacidad, sin mover el diseño. Las transiciones duran unos 200ms con `cubic-bezier(.2,.8,.2,1)`.

### Chips
- **Badge neutro:** píldora `surface-tint` con texto `ink` en 11,5px/650, por ejemplo «Tanda · 3 raciones» o «Abierto ayer».
- **Badge de aviso:** `calabaza-soft` con texto `calabaza-ink`, por ejemplo «Abierto hace 4 días».
- Pueden llevar un icono de 13px delante.
- **«Del jueves»:** badge neutro junto al nombre de un plato traído de otro día, solo en «Plan» (en «Hoy» no se marca). Debajo, «Volver a «…»» como botón secundario con `Undo2`.

### Cards / Containers
- **Corner Style:** 20px.
- **Background:** `surface`.
- **Shadow Strategy:** la del recipiente (ver Elevation & Depth); la comida actual usa «Ahora».
- **Border:** ninguno en modo claro; de 1px en `line-dark` en modo oscuro si hace falta.
- **Internal Padding:** 14px en las comidas; 11–12px en las filas.

### Inputs / Fields
- **Check de la lista:** casilla de 22px con borde de 2px en `ink-muted` y radio de 7px. Marcada, se rellena de albahaca con un tic `on-albahaca`, y el texto de la fila se tacha y pasa a `ink-muted`. La fila entera, de al menos 48px, es la zona táctil.
- **Campos de texto:** no aparecen en el mockup. Radio de 16px, altura de 44px, borde `field-border` (≥ 3:1 contra la tarjeta, WCAG 1.4.11; `line` se queda para tarjetas y separadores) y fondo `background` (más tintado que la tarjeta `surface` donde viven, para que se lean como hueco) y el foco igual que los botones.

- **Modos con explicación** («Cómo se gasta», ficha de alimento): cuando cada opción necesita un ejemplo para elegir bien, no van en un desplegable ni en un segmentado sino como radios apilados dentro de un recipiente (4 px de relleno), cada uno con nombre en Body 650 y detalle en Label `ink-muted`; el elegido se tiñe de `surface-tint` (radio `control`). Lo que la opción elegida necesite saber (el envase de «Por envases») se pide dentro de ella. La casilla que los sustituye («Básico de despensa») va encima y al marcarla desaparecen.
- **Grupos plegables de ajustes** («Más ajustes», ficha de alimento): título Section fijo y debajo un grupo por tema separado por `border`, sin tarjeta; cabecera de ≥ 60 px con nombre en Body 650, una línea de resumen recortada en Label `ink-muted` (en `destructive` si falta algo) y chevron. Pueden abrirse varios; el que tiene un error se abre solo. Una pregunta que destapa un dato («¿Caduca una vez abierto?») va en un recipiente con la casilla a la izquierda y el campo a la derecha, en la misma fila, para que nada salte.
- **Macros en una fila:** cuatro campos iguales en un panel `surface-tint` (radio `inner`), etiqueta Label centrada arriba y la cifra a 17 px/700 `tabular-nums` centrada; caben a 360 px.
- **Selector con buscador** (`SearchSelect`): el disparador es idéntico a un campo (16 px de radio, 44 px, `field-border`, chevrón), lleva `data-search-select-trigger` (`SEARCH_SELECT_TRIGGER`, para devolverle el foco) y su nombre accesible es etiqueta + valor; tocar la etiqueta lo abre. Abre una hoja inferior `surface` con radio `sheet` arriba, de alto según el contenido hasta el 85 % de la pantalla (máx. 560 px), título Section, botón de cierre de 44 px, buscador de texto enfocado (sin acentos y por palabras; sin la X nativa) y filas de 48 px agrupadas por categoría. Las opciones fijas («Crear alimento nuevo…», «Dejar para luego», «No, crear «X»») van arriba y no se filtran: color `primary`, peso 650, icono `Plus` si crean algo y una línea `border` que las separa del resto. La elegida lleva anillo albahaca y tic (`aria-current`) y al abrir se centra en la lista. Sin opciones sueltas muestra `emptyText` («No hay opciones todavía.»). Velo: token `--scrim` (oscuro en los dos temas: tinta verdosa al 45 % en claro, negro al 62 % en oscuro; `bg-scrim`), sin desenfoque; nunca `foreground/NN`, que en oscuro es un velo gris claro que lava la página. Se usa en las listas largas de alimentos y platos; las listas cortas siguen con el select nativo.
- **Buscador de alimentos** (`FoodSearchSelect`, sobre el anterior): la hoja mide siempre lo mismo (85 % de la pantalla, máx. 640 px) y con el teclado abierto se apoya encima de él. Sin escribir: «Crear alimento nuevo…» arriba y la lista de siempre, cada fila con la foto del producto o el icono de su tienda (44 px). Desde 2 letras: «Tus alimentos» (3 y «Ver N más», para que Mercadona se vea sin desplazarse), debajo «En Mercadona» (esqueleto de 2 filas mientras busca; nombre, formato debajo y `Plus` a la derecha, también 5 y «Ver N más») y, fijo abajo sobre una línea `border`, «Crear «X» a mano» en `primary`. Lo propio va siempre antes que lo de fuera; un producto ya vinculado no se repite. Tocar un producto abre la ficha rellena: nada se crea sin verla. «Ver N más» (`MoreButton`) mide 44 px, texto `primary`, y lleva el foco a la primera fila nueva. Las pantallas que eligen de una lista cerrada siguen con `SearchSelect`.
- **Cantidad con unidad** (`QuantityField`; `AmountWithUnit` es su variante ancha para formularios): un solo campo segmentado de 44 px (borde 1 px `field-border`, `rounded-control`, fondo `background`) con la cifra a la izquierda (`inputMode` decimal, `tabular-nums`) y, pegado dentro del mismo borde, el **chip de unidad**: botón de fondo `muted` **sin borde propio** (el del campo es el único; el fondo y el chevrón dicen que se toca, y nada de un borde dentro de otro), radio 12 px (concéntrico con el campo), 13,5 px/650 y `ChevronDown` de 16 px en `ink` que gira 180° al abrir. Nombre accesible «Unidad: rebanada, 30 g. Cambiar unidad» (`aria-haspopup="dialog"`, `aria-expanded`). Tocarlo abre una **hoja inferior** (mismo patrón que `SearchSelect`: Radix Dialog, scrim, `rounded-t-sheet`) titulada «Unidad» con el alimento de subtítulo, `listbox` de opciones de 52 px (nombre a la izquierda, gramos a la derecha en `muted-foreground` tabular, elegida con fondo `muted` y tic), «A ojo» al final tras un separador con «sin pesar» y el pie «Al cambiar de unidad se mantienen los gramos.»; teclado ↑/↓, Inicio/Fin, Enter/Espacio, Escape y foco de vuelta al chip. **Ancho fijo en el compacto** (con varias unidades): el campo mide siempre ~150 px (cifra 64 px, chip 78 px) con cualquier unidad; la unidad larga se corta con «…» y entera está en la hoja. Fuera de gramos, debajo y a la derecha, «= 90 g» en Label `muted-foreground` tabular (`aria-live="polite"`, enlazada con `aria-describedby`); el error ocupa su sitio en `destructive`. Con una sola unidad la unidad es texto fijo sin fondo ni chevrón, pegada a la cifra, y el campo compacto **se ciñe a las dos** (sin hueco a la derecha), alineado a la derecha en el mismo hueco de 150 px para que las filas sigan en columna. «A ojo» quita la cifra y el chip ocupa el campo. **Variante ancha** (`wide`: stock, compra, «Usar», «Mover», bebida de la dieta): etiqueta visible arriba con la equivalencia a la derecha en la misma línea, cifra a 17 px que ocupa el ancho, chip de hasta el 60 % (46 % con −/+) y los −/+ de 44 px fuera del campo con la cifra centrada; con una sola unidad la unidad va en el nombre del campo («Usar (g)»). Al cambiar de unidad la cantidad se convierte, salvo al añadir a la compra (se conserva el número) y en «Usar» (vuelve a 1 o a 50 g). Siempre se guardan gramos.

### Confirmar y avisos de «hecho»
- **Confirmar en el sitio** (`ConfirmFinish`): solo para lo que no se puede deshacer. El botón se cambia por un bloque de radio `inner` (`surface-tint` sobre un recipiente, `surface` dentro de un aviso) con la pregunta en Body, la consecuencia en `ink-muted`, el botón primario que confirma a lo ancho y «Cancelar» al lado. El foco entra en «Cancelar», Escape cierra y el foco vuelve al botón. Sin modal.
- **Aviso flotante** (`FloatingNotice`): recipiente `surface` con sombra flotante sobre la barra inferior; dice qué ha pasado y se cierra solo a los 6 s. Si se puede deshacer lleva «Deshacer» en albahaca y espera mientras ese botón tiene el foco. Los fallos no se cierran solos. Con un sitio al que ir (`action`, p. ej. «Ver el almuerzo en Hoy» tras añadir una opción para hoy) no se cierra solo: lleva una X de 44 px junto al texto y, debajo, el botón principal a lo ancho con `ArrowRight`.
- Lo reversible no pregunta: se hace de un toque y ofrece «Deshacer», salvo que volver a tocar lo mismo ya lo deshaga (marcar en Compra).
- **No perder lo escrito:** un formulario con cambios sin guardar pregunta antes de salir (`LeaveGuard`, «¿Salir sin guardar…?»); un recorrido por pasos guarda el borrador en el móvil; un borrador se descarta con confirmación en la propia tarjeta; y una carga fallida siempre trae «Reintentar».
- **Apuntar una comida desde «Hoy»:** «He comido esto» (botón principal) y «Me la he saltado» guardan sin cambiar de pantalla y sacan el aviso flotante con «Deshacer»; debajo, como enlaces de 44 px, «Revisar antes» (cantidades y stock), «Comí otra cosa» y «Comí fuera». En «Casa» van en plural.

**Igualar lo que falta** (#303): al añadir un alimento tras quitar o bajar una principal, bajo su fila un botón `outline` a lo ancho (≥ 44 px, `Equal`, puede ir en dos líneas): «Igualar la proteína del pollo · 6 ud». Al tocarlo, en el mismo hueco: «Misma proteína que el pollo que has quitado.» (Label `ink-muted`) y «Volver a 1» en texto albahaca a la derecha. Solo en el último añadido.

### Barra de guardar
En los formularios largos (añadir al stock, revisión de la importación, nueva opción, plato, alimento, perfil, medida y «Repasar el stock»), guardar está siempre a la vista: `StickySaveBar`, un recipiente `surface` de radio 20px con sombra flotante, `sticky` encima de la barra inferior (96px + zona segura). Va al final del formulario, así que al llegar abajo ocupa su sitio y no tapa el último campo. Lleva el botón principal a lo ancho y, pegados a él, el error y «Cancelar» si lo hay; las acciones destructivas quedan fuera, debajo. En pantallas de 500px de alto o menos (teclado abierto) no se fija.

### Barra del día
En «Hoy», kcal y macros de cada persona son una barra de 10px sobre carril `surface-tint`: lo **comido** es un tramo liso del color de la persona; por delante, el **plan** es un tramo rayado del mismo color (utilidad `bar-plan`, rayas a 135° de 3px). La **escala es fija**: la barra llega siempre al 125 % del objetivo, así que la meta cae en el mismo sitio en todas y se comparan de un vistazo. La **zona** (`ink` al 25 % por encima de los tramos; en oscuro, aclara) es donde se quiere acabar el día: del 95 % al 105 % del objetivo; en la proteína, del 92 % al 105 % (acaba donde las demás), porque llegar importa y pasarse no, y el plan redondeado suele quedarse un poco corto. Sin rayas ni marcas de objetivo, sin leyenda y sin color de aviso: las cifras van escritas al lado y, para lectores de pantalla, el plan y si lo comido y el plan quedan dentro, por debajo o por encima. El rayado es una trama que distingue datos, no un degradado decorativo.

### Navigation
- **Barra inferior flotante:** 5 destinos (Hoy, Plan, Stock, Compra, Más) con icono y texto de 11px/600. Va separada 10px de los bordes, con radio de 24px y fondo `surface` con sombra flotante.
- **Activo:** el icono va sobre una píldora `surface-tint` de 52×28px y el texto pasa a `ink`. Los inactivos van en `ink-muted`. Lleva `aria-current="page"`.
- **Resumen por grupos** (sección «Perfil»): un solo recipiente con filas separadas por `border`, cada una con icono, nombre en Body 650, sus valores a la vista y un chevrón. La fila se abre en su sitio con los campos y «Guardar»/«Cancelar» propios; solo una a la vez. Al guardar, «Guardado» con tic en su fila. Dentro, el segmentado va con `inPanel`.
- **Segmentado** (Despensa / Nevera / Congelador): carril `surface-tint` con radio de 16px. El segmento elegido es `surface` con sombra corta y lleva `aria-pressed`. En oscuro el segmento elegido es `surface-tint-dark` y el carril `surface-dark`, para que se distinga del fondo de la página. Dentro de un panel tintado (`inPanel`), el carril pasa a `background` / `background-dark` para no fundirse con el panel. En los formularios lleva etiqueta visible encima (`showLabel`); en un filtro basta el `aria-label`.

### Traer la comida de otro día (issue 453)
Hoja inferior desde el «⋯» de almuerzo o cena de «Plan». Lista de radios con los otros días de la semana (fila ≥ 56px, `rounded-inner`, la elegida con fondo `surface-tint`): día corto, plato y una línea de detalle (stock para el día de destino, «Ya comido», badge «No se comió»); lo que no se puede elegir sale apagado y con su motivo. Pie fijo tras una línea: `Segmented` «¿Para quién?», avisos en Label con icono de 14px y un botón a lo ancho que nombra el día («Traer la del jueves»).

### Comida (componente de firma)
Un solo esqueleto para todas las tarjetas de «Hoy»: línea de hora, título y una fila o panel por persona. Abierta, cada fila se convierte en el **panel** de esa persona (`rounded-inner`, 12px de relleno; `surface-tint`, o `surface` si la tarjeta está terminada); sin filas repetidas encima. En «Casa», los paneles van uno debajo del otro, a todo el ancho. Cabecera del panel: el círculo de la persona en lugar de un punto, el nombre (en «Casa») y el estado a la izquierda, y las kcal a la derecha en Body 650. Debajo, el plato (si no todos comen el mismo) y **un ingrediente por línea**, separados por líneas finas `border`, con la cantidad en Quantity siempre a la derecha (en lo añadido, el «⋯» va antes de la cantidad). La última línea la comparten las macros en 12px tabular y «Volver a lo normal»; si no caben, el botón baja. Los textos largos parten de línea. Fuera de los paneles, lo fijo cuando hay cantidades. Con ficha de cocina ya no se lista «Por persona…» (está en «Ver ficha»); desayunos y meriendas, sin ficha, sí enseñan sus ingredientes. «No sale del stock», «No cuenta en el día» y «Volver a lo normal» van solo dentro del panel de esa persona. Los avisos van **al pie de la tarjeta**, debajo de «Ver ficha» y de confirmar, tras una línea fina (27-12-2026: no pesan más que la comida). Cada uno es una fila baja (≥ 48px, `MealNoticeRow`): icono de 18px sin círculo, texto, una línea de detalle en Label y la acción en texto albahaca a la derecha, sin caja («¿Se acabó?», «Batido», «Lo he tomado»). A la vista lo que pide actuar, con el icono en `calabaza` salvo el batido sin marcar: abierto que se estropea o del que queda poco, proteína baja (tocar la fila despliega cómo solucionarlo), batido sin marcar y lo ya descongelado. Lo que solo informa (abiertos sin prisa, raciones preparadas, «En lugar de», lo que faltaba al confirmar) se pliega en una línea con chevron si hay más de uno. Los envases abiertos de un mismo alimento y sitio son una fila («2 abiertos · 125 g») que lleva al alimento; «¿Se acabó?» pregunta por todos y ofrece «Solo uno». `Notice` no se usa dentro de la tarjeta.

**Elegir por persona en «Plan»:** la elección de la tarjeta es de la casa; «Distinta para cada uno» (botón fantasma) la rotula «Para la casa» y abre debajo un panel tintado por persona (punto y nombre en su color, sus radios a lo ancho). Van apilados, como en «Hoy»: los nombres de las opciones no caben en media pantalla. «Igual para los dos» lo cierra. Al abrir, el foco va a la opción de la primera persona; al cerrar, vuelve al botón.

**Añadir o sustituir (#364):** cuando las dos formas valen, el aviso (y el panel, si no hay aviso) lleva dos botones iguales a lo ancho, siempre a la vista: «Añadir · 15 g» / «con la merienda» y «Sustituir · 30 g» / «sin la merienda» (≥ 56px, `rounded-control`, título 14px 650 y segunda línea en Label). La preferida del perfil va primero, con borde `primary` de 2px y título `primary`; la otra, borde `field-border` de 1px. Al guardar, todo a la vez y sin bloquear toques (`ease-enter`): el aviso se recoge (220ms), la fila del batido se abre (300ms), el vaso se llena una vez (`primary` al 45 %, 420ms), las kcal y la dosis cuentan (300ms), los alimentos sustituidos se recogen y el título cruza. La primera carga no anima nada; con «reducir movimiento», solo el fundido.

**El batido se ofrece una vez:** si la tarjeta ya lleva el aviso de proteína baja con su botón, el panel de esa persona no repite «Batido». En el panel el botón es texto albahaca con `Plus` («Batido · 25 g»), corto y claro. En la fila de lo añadido, la cantidad queda a la derecha y «Batido» nunca se parte. En una tarjeta terminada (teñida), los paneles por persona y las etiquetas pasan a `surface` para no fundirse con ella.

### Cómo repartirlo (ficha de cocina, issue 365)
`FoldSection` al final de la ficha, **siempre plegado** al entrar. Dentro, `Segmented` «Platos» / «Cucharones». **Platos:** uno por persona en dos columnas, con borde del color de la persona y su nombre encima; cada alimento se dibuja con área proporcional a los gramos (solo se compara consigo mismo) y debajo va en palabras y con % pequeños. **Cucharones:** cifra Quantity y cucharones dibujados (4 por fila); el peso de la olla, debajo, es opcional. Los dibujos usan solo tokens de `src/index.css`: `--food-<tono>` con `-light` y `-edge` (golden, yellow, brown, cream, green, pink, red, neutral), `--food-sear`, `--food-gloss`, `--food-herb`, `--food-carrot`, `--food-shadow`, `--plate`, `--plate-inner`, `--ladle`, `--ladle-edge`, `--ladle-broth` y `--vessel-shadow`; en oscuro la comida se oscurece un 10 %. Siluetas genéricas por forma (filete, trozos, bolas, grano, tiras, montón), nunca un dibujo por alimento.

### Tarjeta de revisión
Una sola tarjeta «Revisión» en Progreso (una fecha, dos partes), nunca dos filas parecidas. Cabecera: título Section, fecha en Label y, a la derecha, «Cambiar fecha» (fantasma, `primary`). Etiqueta en píldora: «Hoy» (`primary`), «Pendiente», «Falta una parte» o «Hecha» con tic (`surface-tint`). Cada parte lleva un círculo de 28px: número con borde `field-border`; número y borde `primary` en la que toca, que además tiene su botón principal a lo ancho; tic sobre `primary` en la hecha. Las demás son filas pulsables con `ChevronRight`. Si hay algo que hacer, la tarjeta se resalta con anillo `primary` de 2px (`shadow-ahora`) y «Apuntar peso de hoy» pasa a secundario. Al salir a medias de un asistente, el diálogo dice que queda un borrador: «Salir» secundario y «Seguir aquí» principal.

### Aviso
Una sola anatomía (`Notice`): círculo de 36px con un icono de 20px, título en Body 650, detalle en Label `ink-muted` y, si hace algo, el botón debajo del texto o la fila entera pulsable (≥ 44px, con `ChevronRight`). Dos niveles: **atención** (círculo `calabaza-soft` con el icono en `calabaza`, `alert-warning`) cuando pide hacer algo, y **nota** (círculo `surface-tint`; sobre una tarjeta terminada, `surface`) cuando solo informa. El recipiente no se tiñe. Iconos: copo (descongelar), cesta (compra), llama (exceso de kcal), `Beef` (proteína y batido), lista (comidas por confirmar), `PackageOpen` (envase abierto), olla (raciones preparadas), `CalendarCheck` (revisión). Lo estático no lleva `role="status"`: la región viva es solo para lo que cambia y dice una frase corta.

**Aviso que se cierra para siempre:** el de dieta que acaba o se repite, en «Plan», lleva una × de 44 px arriba a la derecha; cerrado no vuelve para esa dieta y solo queda «· repitiéndose» en la línea de la dieta.

**Lista de avisos de «Hoy»:** un recipiente `surface` («Avisos de hoy») con una fila por asunto, separadas por `border`, por urgencia: descongelar, compra (una sola fila para hoy y mañana, con dos nombres y «y N más»), exceso de kcal, proteína y batido (una por persona) y comidas de días anteriores (nota). Cada fila lleva a su arreglo: la sección de «Pendientes», la lista de la compra de esa semana, la propuesta de aligerar o la tarjeta de la comida (estas dos, en la misma pantalla). Título y detalle, máximo dos líneas. Se ven tres; con más, «Ver los N avisos» lleva a «Pendientes».

**Línea fija:** cuando la lista sale por arriba, una línea de 48px (`surface`, sombra flotante) pegada en `--notice-top` (bajo la zona segura o bajo la franja de importación) resume el más urgente en una sola línea, con «+N» y una flecha; al tocarla sube a la lista y enfoca su primera fila. Oculta está `inert` y no ocupa sitio. El `scroll-mt` de la tarjeta de comida parte de la misma variable y deja sitio debajo.

**Dentro de la tarjeta de comida** (envase abierto, raciones preparadas, proteína, lo ya descongelado) son filas entre líneas finas `border`, sin caja propia.

**Propuesta de aligerar:** recipiente `surface` con su cabecera de aviso (llama), la lista en un panel `surface-tint` y sus botones. Si la primera comida pendiente es la de «Ahora», va debajo de ella; si no, encima. Ya respondida, es una nota con «Deshacer».

**A quién habla un aviso:** a quien mira, de tú y sin su nombre («Hoy vas a quedarte en ~96 g de proteína»); de otra persona, por su nombre y en tercera persona («Hoy usuario 2 va a quedarse en…»). «Hoy» solo se dice de hoy: en otro día, «ese día». Lo mismo se dice con la misma voz en la lista, la tarjeta y «Pendientes». Los avisos de «hecho» comparten sitio: el nuevo sustituye al anterior.

**Avisos de la dieta:** en «Hoy» van en la lista de avisos y, completos, en la sección «Avisos de la dieta» de «Pendientes» (un recipiente `surface` con filas `Notice`; «Ver la merienda» es un botón de contorno), junto con el exceso de kcal, que enlaza a «Hoy». Lo que no pide hacer nada (la dieta trae menos proteína a propósito) queda solo en «Pendientes» y en nivel nota. Con la propuesta de aligerar delante, el aviso de proteína de esa persona espera a que responda. En días futuros (los pasados no avisan), una línea desplegable dentro de la tarjeta de kcal (botón de 44 px, `TriangleAlert`, resumen, chevron que gira, `aria-expanded`) que empieza contraída.

**Lo que comí de verdad** (estado actual; lo sustituye «Confirmar comida» en «Patrones aprobados»): al confirmar, quien «Comió» tiene dentro de su panel «Lo que comí» (o «comió»): una fila por principal, con el nombre a la izquierda y a la derecha el campo de cantidad de 150 px (`QuantityField`: cifra y chip de unidad —«g» o la unidad de ración— en un solo campo, con «= N g» debajo), sin apilar la unidad, y el fondo `surface` sobre el panel tintado. Las kcal del panel cambian al escribir. En «Sale del stock» esas líneas son texto, no campos, dentro de un panel `muted` (`rounded-inner`) por persona titulado «Lo principal», sin huecos de campo y con «Cambiar arriba» (`ArrowUp`, texto albahaca, ≥ 44 px) que sube a su tarjeta y enfoca el campo; no se ofrece si arriba no hay campo para ellas (olla, tanda, ración preparada). Debajo, las filas editables bajo «Lo demás se cambia aquí» (solo si hay panel). En las filas de solo lectura en unidad casera va debajo «Ver gramos» (botón con la cifra, ≥ 44 px), que cambia en el sitio a «= 45 g» y vuelve al tocarlo; sin popover ni subrayado. Plegada, el panel enseña solo lo principal que falta o deja culillo. Lo que solo cuenta en kcal (tanda, ración preparada) se dice en Label `ink-muted`, una vez si vale para todas; lo «a ojo» dice «A ojo: no resta del stock» bajo el nombre de cada fila (salvo si se marcó como acabado).

**«Mi día · Casa»:** en «Hoy» y «Pendientes», en casas de dos o más, un segmentado (`aria-label` «Ver») bajo la cabecera. Abre en «Mi día» (solo quien mira: su panel, su barra de kcal, su confirmación —«He comido esto»— y sus pendientes); «Casa» (`?vista=casa`) enseña a todos (la última elección de cada usuario, también la que trae un enlace, se recuerda entre aperturas) y, en «Pendientes», a quién le falta cada comida («Faltan» + punto y nombre). Lo que es de la casa (descongelar, stock) no cambia con la vista; los avisos de la dieta sí: en «Mi día», solo los de quien mira. En «Pendientes», sin nada propio por confirmar, lo dice. Lo resuelto solo (fuera según el plan) nunca ofrece «Deshacer», sino «Cambiar». Con una sola persona no hay selector.

**Comidas plegables en «Hoy»:** toda tarjeta (del plan, libre o puntual) lleva la misma cabecera, idéntica plegada y abierta: la línea de hora («Desayuno · 8:00», «Puntual · 17:30»; «Ahora» si toca) en Label, el título debajo (Body 650, `h2`), la etiqueta «Faltó…» si faltó algo, y en la esquina el chevron con el «⋯» a su izquierda. Un botón cubre la cabecera entera (≥ 44 px, `aria-expanded`/`aria-controls`, el mismo elemento en los dos estados para no perder el foco). Plegada, debajo van las filas por persona (ver «Filas de persona»). Empieza abierta solo la de «Ahora» o la pedida con `comida=`; lo que la persona toca manda y se recalcula al cambiar de día. La de «Ahora» conserva su anillo (`shadow-ahora`). **Acciones de la plegada** (#124): bajo la cabecera de una comida por confirmar, una fila de fichas iguales (≥ 56 px, icono sobre texto, 6 px de separación): «Comido» (primario, `Utensils`; su nombre accesible es la frase entera, «He comido esto»), «Cambiar» (contorno; solo si hoy se ofrece, y abre las opciones debajo), «Fuera» (contorno) y «Saltada» (`secondary`, al instante con «Deshacer»). Donde no hay «Cambiar», su hueco es de «Otra cosa» (contorno, #303). Con cuatro, por debajo de 360 px van en dos filas. Si aún no es hora y la comida rota, solo «Cambiar merienda» a lo ancho. En «Casa», con alguien por confirmar, los círculos dicen quién lo ha hecho ya y debajo va un único «Confirmar lo de Usuario 2»; si alguien tiene la comida quitada, el botón nombra a quien sí la tiene (nunca «Hemos comido esto») y confirmar no le apunta nada. **Puntual plegada y pendiente** (#448): desde 30 min antes de su hora (y siempre en días pasados; nunca en futuros), dos fichas iguales, «Comido» (primario, `Utensils`; apunta al momento, sin revisión) y «Editar» (contorno, `PencilLine`; solo si nadie la ha confirmado); borrar sigue en «⋯». En «Casa» con alguien ya confirmado, las filas y un botón a lo ancho «Confirmar lo de Usuario 2». Mientras guarda, «Comido» dice «Guardando…» y las dos quedan inactivas. No llevan acciones en la plegada las libres, terminadas, quitadas, en día sin plan o con platos distintos. Desplegada no las repite. **Cambiar de opción** (#303): cada opción lleva sus kcal a la derecha (13,5px/650, tabular; en «Casa» con varias personas, bajo el nombre, una por persona). Si el cambio mueve otra comida pendiente 10 kcal o más, bajo el panel (o bajo las fichas) sale una línea en Label `ink-muted` con `Scale`: «Para cuadrar el día, la merienda pasa de 364 a **345 kcal**.» La comida libre desplegada lleva dentro del panel de cada persona «¿Cómo fue?» con `Pills` Ligera · Normal · Copiosa y la nota «Sin marcar cuenta como normal.»; sin sello ni tic.

**Filas de persona** (26-12-2026): una fila por persona con un círculo de 28 px en el fondo suave de su color (`person-1`/`person-2` al 15 %) con el icono de lo que hizo (Comí `Utensils`, Otra cosa `Shuffle`, Fuera `MapPin`, Saltada `Ban`, sin registrar `CircleDashed`, pendiente `Clock`, aligerada, cena ligera o quitada `Feather`; nunca un tic genérico) y «Usuario 1 · comió · 540 kcal»; en «Mi día», sin nombre y en primera persona («Comí · 450 kcal»). En una comida pendiente solo salen si hay algo que decir (alguien fuera o ya confirmado, platos distintos, solo para uno, día sin plan de uno, aligerada, cena ligera o quitada), y entonces salen los de todos los que se ven. Pendientes sin kcal; confirmadas con kcal. Macros y nota de lo estimado, solo al abrir. Con platos distintos la cabecera se queda en la hora y cada fila lleva el plato en negrita y debajo «Usuario 1 · estado · kcal».

**Terminada y tachado** (26-12-2026): fondo `surface-tint` y sin sombra cuando todos los que se ven tienen registro o nada que confirmar; pendiente, fondo liso. El plato va **tachado** en `ink-muted` solo si nadie de la casa que se ve lo comió (plato a plato con platos distintos); un plan de fuera aún no llegado no se tacha. Sin sello ni etiqueta de estado aparte: lo dice la fila. Sin comer el plato no hay avisos de stock. **Ya terminada no hay «Ver ficha»** (ni suelta ni en el «⋯») y del envase abierto solo queda el que ofrece «¿Se acabó?» (dónde está y cuánto queda, sin fechas ni «usa ese»): esos avisos son para antes de comer.

**Resumen del día en «Hoy»** (fase 44 E): por persona, punto y nombre a la izquierda y las kcal a la derecha con lo comido en Section (16px/700) y el resto en Label `ink-muted` («**1.296** / 2.346 kcal»). En los macros, la letra (**P**, **H**, **G**) va en negrita `ink` y las cifras en Label `ink-muted`, cada macro sin partirse. Entre personas, una línea `line`. **En «Casa»** (con dos o más personas) cada fila se abre plegada: nombre y kcal, barra y una línea «Proteína · **96** / 166 g» (Label `ink-muted`, lo comido en `ink`). Toda la fila es un botón (≥ 44 px, `aria-expanded`); al tocarla sale lo de esa persona: las tres barras de macros (en lugar de la línea de proteína), «Plan del día», «Proteína por comida», la etapa, las comidas sin registrar, «Qué encaja ahora» y la tendencia. No se recuerda abierta. «Mi día» no cambia.

**«Plan», decidir el día** (issue 239, boceto aprobado): cabecera con «Plan», «Nevera» (`outline`, `Printer`) y un «⋯» (`RowMenu` con `triggerVariant="outline"`) con las herramientas de la semana (que viven en `/plan/semana` con un `FoldSection` por herramienta) y, tras una línea, «Elegir opciones», «Opciones propias» e «Importar dieta». Debajo, una línea que es un enlace a la dieta actual («**Dieta actual**, semana N, hasta el 11 de enero» con chevrón, 44 px). «Importar dieta» solo se ve como botón si no hay dieta para la semana o quedan 3 días o menos (tarjeta con círculo `warning-soft` y botón a lo ancho). Sin dieta no hay «Nevera» y se ofrece «Ver la última dieta». Después, la fila de semana (`WeekNav`), la tira de días con **como mucho un icono** por día y el título del día con «hoy» al lado. **Cada opción** dice si hay en casa y, en una rejilla punto-nombre (color de persona) y cifras, la proteína y kcal de cada persona («Fuera en esta comida» si falta). **Marcar y quitar «fuera»** (issue 247, boceto aprobado): el «⋯» de cada comida lleva «<nombre> fuera» por cada persona que está en casa (dos toques) y, tras una línea, «Para toda la semana» y «Añadir opción». El **chip de «fuera»** (píldora `secondary` con `Plane` y chevrón, zona táctil de 44 px) solo sale si alguien falta y abre un menú: «<nombre> come en casa» (con una segunda línea en Label `ink-muted`: «Solo esta cena») y, tras una línea, «<nombre> también fuera». Si la ausencia es de una regla semanal, la opción dice «Fuera cada viernes», la segunda línea «Solo el viernes 25. Los demás viernes sigue fuera.» y el menú enlaza a «Fuera cada semana». Con todos fuera, la tarjeta va tintada y dice «No se planifica ni se compra». **Bloque de ausencia:** al mirar un día (de hoy en adelante) en el que alguien está fuera, marcado a mano el día entero o dentro de un tramo de varios días, sobre las comidas hay un recipiente con, por persona (separadas por una línea), punto de color y «<nombre> está fuera», «Del viernes 25 al domingo 27» (y «Este día, menos la cena» si aplica) y dos botones `outline` a medias, «Quitar este día» y «Quitar los 3 días» («Quitar los 2 días que quedan» si ya empezó; el texto puede ir en dos líneas). Se quita al momento, con aviso y «Deshacer». Sin nadie fuera no sale nada; una comida suelta o una regla se quedan en su chip. Tras «Marcar fuera» en «Fuera varios días» se vuelve a «Plan», al primer día marcado, con el bloque y «Deshacer»; en esa herramienta, arriba, «Ya marcadas» lista cada tramo vigente o futuro («Del vie 25 al dom 27 dic · 3 días», con «Quitar»). **Lo pasado y lo confirmado** por quienes comen en casa es una tarjeta tintada de solo lectura: badge («Confirmada», «A medias», «Sin registrar», «Fuera»), plato, una línea por persona y «Corregir lo que comimos» / «Apuntar lo que comimos» (botón de texto albahaca), que abre «Hoy» en ese día; pasados 7 días no hay acción. «Tandas de la semana» va al final del día. Los avisos de «hecho» usan un único `FloatingNotice`; los errores se quedan en su sitio.

**«Dieta guardada»** (final de la importación): en la ficha de la dieta, solo al llegar de guardar. Un recipiente con un círculo de 36 px `secondary` con `Check` en albahaca, el título en Section y una frase en Body `ink-muted` sobre la compra (si empieza más adelante, desde cuándo y de qué días); si a alguien le faltan medidas, bajo una línea `line`, el círculo `warning-soft` con `TriangleAlert`; luego «Ver la compra» (principal, a lo ancho) y «Apuntar medidas» · «Elegir opciones» (contorno, a medias). Mientras la tarjeta está, «Elegir opciones» no se repite sobre la ficha.

### Fila de la compra

**Una línea por producto, como en cualquier lista de la compra** (fase 44 E, boceto `compra-fila-2.html`, propuesta B, sin su segunda línea). La fila es casilla · foto de 36px (si hay) · nombre · cantidad en Quantity alineada a la derecha. Nada más: ni iconos, ni flecha, ni punto, **ni subtítulo**. El nombre baja a 2 o 3 líneas antes de mover la cantidad, que no se parte (`whitespace-nowrap`; solo las unidades de varias palabras bajan de línea).

- **Detalles**, en toda fila con datos o en la que se pueda cambiar la tienda o el alimento: envase, «En casa», «Ya comprado», «Nota» (en «Comprado», solo el envase), en un panel `surface-tint` bajo la fila, una línea por dato con la etiqueta en Label `ink-muted` a la izquierda y el valor a la derecha. Debajo, separados por una línea `line`, «Dónde se compra» (segmentado de dos columnas) y «Cambiar este alimento en la dieta».
- **Deslizar a la izquierda** descubre las acciones a la derecha, de 76px de ancho y a toda la altura de la fila, icono sobre texto: «Detalles» (`surface-tint`, `Info`), «Comidas» (`surface-tint`, `Utensils`; una raya `surface` separa las dos) y «Ajustar» (`albahaca` con `on-albahaca`, `SlidersHorizontal`); en las «hay / no hay», «Quitar» (`destructive`) en lugar de «Ajustar». Solo una fila abierta; tocar fuera o deslizar a la derecha la cierra. Pulsar una acción cierra la fila y abre debajo lo suyo. «Quitar» un producto de la casa no pregunta: la fila desaparece y sale el aviso flotante «Quitado X de la lista» con «Deshacer».
- Los botones están siempre en el DOM: al recibir el foco, la fila se abre sola; Escape o llevar el foco fuera la cierra. Quien ve y toca no tiene otra vía que el gesto (excepción asumida a WCAG 2.5.7 al elegir la propuesta B).
- Mientras nadie haya deslizado nunca, una línea pequeña `ink-muted` centrada arriba de la lista: «Desliza una fila para ver sus acciones».

La fila llega hasta los bordes de la tarjeta (para que las acciones queden a ras) y la línea `line` que separa filas no. Toda la fila marca y desmarca (casilla, foto y nombre son una sola zona táctil); tocar la cantidad abre su editor («Ajustar»), que solo lleva lo de comprar: cantidad con su unidad (el campo con chip de unidad), «Dónde lo guardas», «Comprado» y, debajo, «Esta vez no» y «Quitar lo añadido» en la misma línea (bajan si no caben). El editor y «Detalles» no se cierran solos: el editor se cierra al comprar, al volver a tocar la cantidad o al abrir otra fila. «Comidas» y la cantidad de un producto de casa sí se ocultan a los 30 s sin tocarlas. Marcar no saca aviso flotante: tocar de nuevo durante la espera lo deshace.

### Cabecera de Stock

Tres filas, iguales cargando, vacío y con error. Fila 1: «Stock», «⋯» (contorno; «Repasar» y «Ticket», cada uno con su línea) y «+»; no se esconden al buscar. Fila 2: el buscador «¿Tengo…?» solo, a todo el ancho; al enfocar o escribir sale «Cancelar» a su derecha. Fila 3: un solo segmentado, Nevera · Despensa · Congelador · Hogar (este solo si hay productos de casa), con cada opción tan ancha como su texto; buscando, a la misma altura, «En todos los sitios» y el recuento.

**Fila de un alimento:** foto de 56 px, nombre, los envases de ese sitio («1 abierto · 2 cerrados», «Paquete 2», «Suelto», y «a ojo» si lo es), el aviso calabaza si urge y, si hay en otro sitio, «y 900 g en el congelador» con su icono. La cifra es lo de ese sitio; buscando, el total y debajo el desglose por sitio.

### Cifra grande

Cuando una pantalla tiene un protagonista numérico, va a 44px/800 tabular con la unidad pequeña en `ink-muted` al lado (fase 44 E):

- **Ficha de un alimento:** el total, en gramos (nunca kilos) y en envases lo que va «por envase», el mismo formato que en cada sitio y en cada envase. Arriba, sobre el fondo de página: foto, nombre (dos líneas como mucho), dónde está («En la despensa» con su icono; «En nevera y congelador») y un botón lápiz de 44 px («Editar alimento»). La tarjeta resumen lleva la cifra y, si hay un abierto que corre prisa, un aviso calabaza a todo el ancho; en lo que va «por envase», «Se gasta a ojo: solo baja con «Se acabó».». Sin nada: «No queda nada en casa» y «Añadir al stock» primario. Debajo, un apartado por sitio (Nevera, Despensa, Congelador; «Envase» si solo hay uno), con subtotal solo si hay dos filas o más. Los envases iguales van en una fila («3 paquetes cerrados», «300 g cada uno»); los paquetes numerados, cada uno en la suya. Al final, «Añadir al stock» de contorno y, discretos (ghost, `ink-muted`), «Poner en la dieta en lugar de…» y «No queda nada», cuya pregunta dice la cantidad real.
- **Tarjeta de envase** (la misma en la ficha del alimento y en la del envase): nombre, estado y cantidad. Con varios se despliega una cada vez. Desplegada, cuatro botones iguales de 56 px con icono sobre texto: «Usar» («Se acabó» en lo que va por envases; nada en un plato), «Mover», «Tirar» (en `destructive`) y «Corregir». Cada uno abre su panel debajo y cierra el otro. «Tirar» es su propia confirmación: el botón dice cuánto y de dónde. «Corregir» tiene un solo «Guardar». Lo que vacía un envase se deshace desde el aviso flotante.
- **Paquetes y sobrante** (#287, «Dónde guardar» y «Añadir al stock»): el total comprado es un campo grande en la cabecera de la tarjeta (128 px, 21 px/750). Dentro del plegable «Paquetes», una barra de 24 px que es la compra entera (un tramo `primary` numerado por paquete y el sobrante rayado, `bar-spare`), la línea «en paquetes + de sobrante = total», una fila por comida con su campo de 98 px y, la última, «Sobrante» (solo cifra). Al enfocar un campo se abre debajo una franja con − y + de 10 g, la pista y volver a lo propuesto. El recorte va en una nota `warning-soft` con «Deshacer». Movimiento: bordes de la barra y cifras a la vez (360 ms, `ease-enter`); franjas y notas 300 ms al abrir y 220 ms al cerrar; tachado 280 ms; con reducir movimiento, al instante.
- **Mover** (el panel de «Mover» de la tarjeta de envase): «Mover» a la izquierda y el segmentado «Todo / Una parte» a la derecha; con «Una parte», la cantidad con −/+ y «Se queda 1 paquete en la nevera»; debajo, un botón de contorno por cada destino («A la despensa», «Al congelador») que mueve al tocarlo. La pregunta del descongelado, la del resto que quedaría en el congelador o el aviso de sitio ocupan el lugar de los destinos.
- **Proteína en «Progreso › Comida»:** la media en grande, «Con batido N de M días» en Label, la gráfica con la línea del objetivo (y la del mínimo, solo de referencia) y «Días con poca proteína»: los que quedan por debajo del objetivo −8 %, la misma vara que en «Hoy». Sin insignias «Cumple» ni «Por debajo del mínimo».

### Fila plegable de la tarjeta del total
Dentro de la tarjeta de la cifra grande, a sangre tras un separador: botón con `aria-expanded` (≥ 44 px), título y detalle a la izquierda, resultado a la derecha (lo que falta, en etiqueta `warning-soft`) y barra de lo gastado solo si alcanza. Desplegada, una fila enlace por elemento (cuándo, qué, cifra por persona con punto y nombre, total) y lo que no cuenta, al final sobre `background`.

### Tira de búsqueda del plan
La tira de días en modo búsqueda (≥ 64 px): resaltados los días en que sale lo buscado, con sus gramos (o «2 com.» si son varios alimentos; un punto si va a gusto) debajo; tocar uno baja hasta él. Debajo, resumen, enlace a Stock y una tarjeta por día con las filas de la fila plegable.

### Patrones aprobados (04-12-2026, implementados)

Elegidos por usuario 1 sobre tres bocetos (captura: `docs/design/referencia/patrones-*.png`). Sustituyen a lo que hay hoy en esas pantallas; hasta que se implementen, lo descrito arriba sobre esas piezas es el estado actual, no el objetivo.

- **Confirmar comida** (`/comida/:date/:meal`): una tarjeta por persona, **una debajo de otra** (los campos no caben en media pantalla). Cabecera con punto y nombre en su color y «≈ N kcal» a la derecha en Label. El estado («Comió», «Otra cosa», «Fuera», «Se la saltó») son **píldoras de 36 px** de alto con 44 px de zona táctil; la elegida va en albahaca con tic. Cada alimento es una fila de ≥ 52 px: nombre en 14,5px/650 a la izquierda, campo de cantidad fijo de 150 px a la derecha (cifra y chip de unidad que abre la hoja «Unidad», «= N g» debajo; ya no es el campo de 92 px con la unidad dentro ni el desplegable nativo apilado) y un botón «⋯» de 44 px que agrupa «Cambiar» y «Quitar». «Añadir alimento» es un botón de texto albahaca con `Plus`. «Sale del stock» es una tarjeta aparte que resume («1 ración del congelador · 4 cosas a mano»), lleva la etiqueta de aviso «Faltan N», enseña solo las filas que faltan (lo principal, en su panel «Lo principal») y pliega el resto en «Ver todo lo que sale (N)». El botón primario nombra a quién confirma («Confirmar al usuario 1 y usuario 2»). A 360 px nada se sale por la derecha. **Plegado (#361):** con dos o más personas, la cabecera entera de cada tarjeta es un botón (≥ 48 px, `aria-expanded`, chevrón que gira a la derecha de las kcal) y la tarjeta se anima como `FoldSection`. Abierta la de quien mira; las demás enseñan el estado en 13,5px/650 y lo comido en `ink-muted`, máximo dos líneas; un error sale debajo en `destructive` con `CircleAlert`. El panel de «también» («Lo que comió X») pliega igual. Con una sola persona no hay chevrón.
- **Comida confirmada en «Hoy»:** la misma cabecera y las mismas filas que las demás («Comidas plegables» y «Filas de persona», en Components), con fondo `surface-tint` y sin sombra. **Menú «⋯»** (comidas del plan y puntuales): en «Casa», un grupo por persona (su círculo, «Cambiar», «Deshacer», cada uno solo lo que puede hacer hoy) y, tras un separador, lo de toda la comida («Ver ficha», «Editar comida», «Borrar comida»); en «Mi día», sin nombres. Cada grupo tiene nombre accesible y se recorre con teclado. «Deshacer» no pregunta: deshace al tocarlo y el aviso flotante dice qué vuelve al stock.
- **Objetivo diario (perfil):** la cifra de kcal es la protagonista (48px/800, tabular, «kcal» en 18px `ink-muted`); debajo, proteína, grasa e hidratos en tres columnas Quantity separadas por una línea `line`. «Cómo sale» es un panel `surface-tint` con la **fórmula en fichas**: «1.781 basal × 1,55 actividad − 15 % objetivo = 2.346 kcal», cada ficha `surface` con radio 12px y el resultado en albahaca; debajo, en Label, de dónde sale la basal («masa magra de 65,3 kg, medida del 2 dic»). **«Cómo sale»** (#111) se pliega con su cabecera (botón ≥ 44 px, «Menos» / «Ver cada número»): la fórmula queda siempre visible y abre además Calorías → Proteína → Grasa → Hidratos, cada paso con su cifra, una frase con los números de la persona y, si toca, «Tope aplicado»/«Suelo aplicado». Quién fija cada cifra va con icono y palabra («Etapa» o «Manual» en píldora `ink`; «Táper» en `surface`). Empieza siempre plegado. Debajo de los macros, y antes de «Cómo sale», van lo que se puede hacer con la cifra: la corrección de kcal (línea `line` arriba, «Ver por qué» y «Quitar» como texto en albahaca), con etapa activa el aviso «Ahora manda la etapa, hasta el X» (panel `surface-tint` con icono en círculo `surface`; dice con cuántas kcal vuelve el perfil, y se repite en el grupo «Objetivo» con «Ver la etapa») y el botón «Cambiar objetivo», que abre y enfoca ese grupo.
- **Orden del perfil:** objetivo diario, «Perfil», etapas, horario y nutricionista; «Progreso» es un botón junto al nombre. **Primer uso:** en lugar del objetivo, una tarjeta con dos pasos numerados («Paso 1 de 2: tus datos» con «Rellenar», «Paso 2 de 2: tu primer peso» con «Apuntar peso»); sin «Etapas» hasta tener objetivo.
- **Medidas (perfil):** un recipiente con filas de ≥ 52 px: fecha y aparato en Label a la izquierda con la diferencia frente a la medida anterior como etiqueta debajo («−0,8 kg»; la más reciente en albahaca, las demás neutras), y a la derecha el peso en Quantity y el % de grasa tabular alineados en columna.

### Esqueletos de carga
Toda carga de datos de una pantalla, menú, hoja o apartado se enseña con un **esqueleto con la forma real** de lo que va a llegar, nunca con texto, spinner ni hueco en blanco.
- **Espera y movimiento:** nada visible los primeros 200 ms; después, pulso suave (estático con `prefers-reduced-motion`). El lector de pantalla oye «Cargando…» desde el principio.
- **Qué pulsa:** solo lo que depende de datos. La flecha de volver, el título fijo, la navegación y los controles ya conocidos se pintan reales.
- **Tonos:** superficies de la tarjeta (`card`, `rounded-card`, `shadow-recipiente`); texto en `border`, secundario y bloques en `secondary`, el botón principal en `primary`.
- **Piezas:** `SkeletonFrame`, `Bar`, `SoftBar`, `Shell` y `SegmentedSkeleton` en `Skeleton.tsx`; los de cada pantalla en `screenSkeletons.tsx`.
- **Sin saltos (issue 354):** el hueco mide lo que medirá el contenido, y una pantalla no se pinta por partes si lo que llega después empujaría lo ya pintado: «Hoy» y «Pendientes» esperan también a sus avisos (`useSettled`, tope de 2,5 s).
- **No llevan:** acciones en curso (el botón cambia a «Guardando…»), búsquedas dentro de un desplegable ya tienen sus filas grises, y avisos opcionales que pueden no salir.

## Movimiento (issue 109)

La animación sirve a la continuidad y al acuse, nunca bloquea ni hace esperar. Piezas compartidas en `src/components/motion.ts`, `slideDirection.ts` y `SlidingPill.tsx`.

- **Curva:** `ease-enter` (`cubic-bezier(.16,1,.3,1)`), sin rebote, para entradas y desplazamientos. Las salidas son más cortas que las entradas (hoja: 300 ms al entrar, 200 ms al salir).
- **Elegido que se desliza:** en la barra inferior, los segmentados y la tira de días, el fondo de la opción viaja hasta la nueva (250 ms). Las píldoras de ancho variable solo funden el color.
- **Dirección:** al cambiar de pestaña, de día o de semana, lo nuevo entra desde el lado hacia el que se avanza, con fundido. La primera carga no se anima.
- **Hojas inferiores:** suben desde abajo mientras el fondo se oscurece, y bajan al cerrar.
- **Confirmar una comida (el único gesto con personalidad):** al volver a «Hoy», con la tarjeta ya a la vista (350 ms después de cargar el día), una tapa de táper baja sobre la tarjeta (240 ms), se dibuja el tic, la tarjeta se recoge debajo y la tapa se funde; después suben las barras del día. Desde que cae acaba en 0,72 s (los relojes cuentan desde que se pinta), no recibe toques y tocar la tarjeta lo corta. Con reducir movimiento, solo el fundido con el tic ya dibujado. La **puntual** (#448) hace el mismo gesto al confirmarla en la propia tarjeta, sin la espera de llegada (ya se ve): las barras y el aviso salen a los 380 ms aunque los datos lleguen antes, y «Deshacer» la devuelve a su altura con un pulso.
- **Plegar y desplegar tarjetas:** la altura se anima (340 ms al abrir, 220 ms al recoger). Toda tarjeta plegada lleva chevron, también con «⋯».
- **Transformación en el sitio (#460):** al cambiar de desayuno o plato la tarjeta no se desmonta. Lo elegido se pone verde al tocar (120 ms), la lista aguanta 120 ms y se pliega; el contenido que cambia en su hueco funde lo viejo (120 ms) y sube 8 px lo nuevo (`SwapContent`, 300 ms de altura); las filas que se van se pliegan y las nuevas se abren en 300 ms, y las comunes no se mueven (`AppearList`); las cifras cuentan en 300 ms desde lo que se ve.
- **Aligerar y deshacer (#461):** la propuesta se convierte en el resultado en la misma tarjeta (`CompensationNotice`): la lista se pliega en 420 ms, el fondo pasa a tinte en 300 ms, el texto cambia en su hueco y la pluma cae donde estaba la llama (520 ms). Las comidas empiezan 160 ms después (`MealSlot`; al deshacer, sin espera): la quitada se tacha, se tinta y pasa de alto sin saltar.
- **Quitar algo de una lista (#464):** al pasar a la nevera o acabar un envase, la fila acusa primero (tic dibujado; en Stock, nombre tachado), aguanta 240 ms y se pliega en 380 ms; con la última se van su tarjeta o su sitio, las cifras cambian en su hueco y «Deshacer» la vuelve a abrir (`Fold` y `useLeaving`). Solo lo que se acaba de tocar; con reducir movimiento, un salto con fundido.
- **Nada se anima tapado:** al irse un esqueleto, el contenido que ocupa su sitio entra con un fundido escalonado (desde el lado de la pestaña si se acaba de cambiar; si no, desde abajo). Lo hace `SkeletonFrame` solo (`revealContent.ts`): una pantalla nueva no tiene que añadir nada. Mientras la pantalla de carga tapa la app, las entradas esperan (`whenUncovered` en `src/lib/splash.ts`).
- **Acuse y pulido:** el aviso flotante entra desde abajo y se funde al salir; las barras del día crecen y la cifra de kcal comidas cuenta; el nombre tachado en Compra aparece fundiendo la línea; el error de un formulario se sacude una vez; las líneas de las gráficas se dibujan; las listas de Hoy, Compra y Stock entran escalonadas solo la primera vez (`useFirstLoad`), nunca al hacer scroll.
- **Guardar sin salir de la pantalla:** el tic de «Guardado» se dibuja (`DrawnCheck`). Si al guardar se navega, no hay tic: nunca se hace esperar para enseñarlo.
- **Pasos y hojas:** los pasos de importar una dieta y el cambio de semana en «Para la nevera» entran desde el lado hacia el que se avanza.
- **Deshacer:** lo que vuelve a como estaba pulsa una vez, solo opacidad (`usePulseOnChange`); un aviso flotante que cambia de texto sin irse, también.
- **La cuenta de Compra** (#309): las líneas entran en orden de lectura (fundido y 6 px desde arriba, 30 ms entre una y otra, tope en la octava), la regla se dibuja desde la derecha y «A comprar» cuenta de lo que hace falta a lo que se compra.
- **Confirmar: cómo comió (#462):** la pastilla elegida se pone verde en 120 ms y la anterior lo pierde (el texto cambia a los 50 ms; no se desliza un fondo); lo de debajo cambia en su hueco y la tarjeta ajusta la altura en 300 ms («Se la saltó» la pliega hasta cero), y las kcal de la cabecera funden al aparecer o irse (`FadePresence`).
- **Cambiar de plato (issue 453):** el que se va sale 14px hacia el lado contrario a su día de origen (100 ms, `ease-in`, desde 40 ms si baja una hoja) y el nuevo entra desde él (280 ms, sin hueco entre ambos); proteína y kcal cuentan desde el valor anterior (300 ms), la etiqueta y «Volver a…» se funden (200 ms desde 120 ms) y la tarjeta anima su altura. Con varias opciones solo se mueve el radio traído. «Deshacer» y «Volver a…» hacen el camino inverso, sin pulso. Solo tras una acción de la persona. En la hoja, el fondo del día elegido y los avisos del pie funden en 150 ms.
- **Apuntar desde «Qué encaja ahora» (#463):** la hoja baja como las demás sin vaciarse; las barras y las cifras suben en 300 ms y, a los 120 ms, se abre el hueco de la puntual en su hora (300 ms) mientras la tarjeta crece de 0,94 a 1 desde arriba (420 ms, `Appear arriving`). «Deshacer» la funde y cierra el hueco en 300 ms sin esperar a los datos.
- **Reducir movimiento:** nada se desplaza; queda el fundido.

## Prohibido

Patrones genéricos o torpes que han salido en la app y no deben volver. Una revisión de diseño (`/impeccable critique`, `audit`, `polish`) los trata como fallos, no como gustos.

- **Desbordar el ancho.** Nada se sale por la derecha a 360 px ni queda cortado («Cam…»). Si dos columnas no caben, se apilan.
- **Desplegable para pocas opciones.** Un estado de 2 a 5 opciones es un segmentado o píldoras, no un `<select>`.
- **Enlaces de texto subrayados como acción en una fila** («Cambiar», «Editar»). Las acciones de fila son botones de icono de 44 px o un menú «⋯».
- **Varias acciones del mismo peso juntas** (Editar + Deshacer en cada fila). Una acción principal visible; las demás, en un menú o en la pantalla siguiente.
- **Lo terminado igual que lo pendiente.** Una comida confirmada, una compra hecha o un aviso resuelto cambian de aspecto (tinte, sello, tachado), no solo de texto.
- **Repetir la misma frase por persona** («Usuario 1 comió esto», «Usuario 2 comió esto»). Si coinciden, una sola línea que nombra a los dos.
- **Cifras importantes en un párrafo gris.** Cálculos, objetivos y medidas se muestran como cifras tabulares alineadas, fórmulas o filas, nunca como texto corrido «triste».
- **Campos donde el valor no cabe** (una fecha cortada en un selector, un número que se esconde). Se mide con el valor más largo real.
- **Todo con el mismo peso visual.** Tarjeta blanca con lista plana y nada que destaque: cada pantalla tiene un protagonista.
- **Formularios largos en una sola tarjeta sin aire.** Se agrupan por tema, con título de sección y lo opcional plegado.
- **Listas planas con chevron como única pista** de que algo se abre o se toca.
- **shadcn sin tunear:** radios, alturas, colores o sombras por defecto en vez de los tokens de este documento.

## Do's and Don'ts

### Do:
- **Do** muestra las cantidades de las dos personas a todo el ancho, una debajo de otra, con el nombre visible.
- **Do** usa cifras tabulares en todo número que se compare.
- **Do** reserva la calabaza para lo que pide atención y acompáñala de texto e icono.
- **Do** diseña y comprueba cada pantalla en claro y en oscuro antes de darla por buena.
- **Do** mantén las zonas táctiles de al menos 44px (48px en las filas de la lista) y 8px entre ellas.
- **Do** escribe con tuteo cercano y breve; los botones nombran la acción.

### Don't:
- **Don't** pongas bordes de color a la izquierda en tarjetas, filas o avisos.
- **Don't** uses degradados, cristal ni desenfoque decorativo (el rayado del plan en la barra del día es una trama de datos, no cuenta).
- **Don't** pongas más de un anillo de «Ahora» por pantalla.
- **Don't** pongas emojis en lugar de iconos ni mezcles familias de iconos.
- **Don't** añadas una segunda familia tipográfica ni etiquetas pequeñas encima de los títulos.
- **Don't** uses los colores de Ficha, Báscula, Cítrico o Escarcha: quedaron descartados.

## Marca y pantalla de carga (mejora 57)

- **Símbolo**: «Vapor sobre táper», fuente de verdad `assets/brand/taper-icono.svg`; no se redibuja. `npm run generate-brand-assets` genera de él `public/` (favicon SVG que cambia con `prefers-color-scheme`, PWA 64/192/512, maskable, Apple touch, `.ico`) y los recursos de Android (icono adaptativo con colores en `values`/`values-night`, capa `monochrome` y pantalla de arranque).
- **Variantes**: oscura (fondo `background-dark`, táper `primary-dark`, vapor `foreground-dark`) y clara (fondo `background`, táper `primary`, vapor verde suave `#86B89D`, único valor fuera de los tokens, solo en el icono y la pantalla de carga). El manifiesto usa la oscura; la clara queda preparada en `public/*-light-*`.
- **Wordmark**: «Táper» en Figtree Bold 700, tracking −0,02 em (`BrandMark`). El nombre no aparece en la pantalla de carga.
- **Pantalla de carga** (`#splash` en `index.html`, solo CSS, `src/lib/splash.ts` y `SplashGate`): apertura (rebote, tapa que se entreabre, vapor que aparece con un fundido suave, curva a curva), bucle de vapor (ciclo de 1,5 s, desfase de un tercio entre curvas) y un fundido de 250 ms en cuanto la primera pantalla está lista (sin esqueletos), sin tiempo mínimo: nunca retrasa el contenido. Con `prefers-reduced-motion`: símbolo quieto y el mismo fundido.
