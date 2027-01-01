// Genera todos los iconos de «Táper» desde assets/brand/taper-icono.svg (fuente de verdad del símbolo).
// Salidas: public/ (favicon SVG adaptable, PNG de la PWA, maskable, monocromo, Apple touch, .ico) y android/ (mipmaps
// heredados, vectores del icono adaptativo con colores por tema y pantalla de arranque).
// Uso: npm run generate-brand-assets
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import sharp from 'sharp'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const src = readFileSync(join(root, 'assets/brand/taper-icono.svg'), 'utf8')
const pathOf = (id) => src.match(new RegExp(`<path id="${id}" d="([^"]+)"`))[1]
const TAPER = pathOf('taper-forma')
const VAPOR = ['vapor-izquierda', 'vapor-central', 'vapor-derecha'].map(pathOf)

const SIZE = 1096
// Colores del tema (src/index.css). El vapor claro es un verde suave que se lee sobre el fondo claro.
const DARK = { bg: '#0F1411', taper: '#7CC79C', vapor: '#E8EEE9' }
const LIGHT = { bg: '#F3F5EF', taper: '#2F6B4F', vapor: '#86B89D' }

const write = (file, data) => {
  const path = join(root, file)
  mkdirSync(dirname(path), { recursive: true })
  writeFileSync(path, data)
}

const symbol = (c) =>
  `<path fill="${c.taper}" d="${TAPER}"/>` + VAPOR.map((d) => `<path fill="${c.vapor}" d="${d}"/>`).join('')

// Caja del símbolo sin fondo, para centrarlo y escalarlo en cada formato.
const probe = await sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${SIZE} ${SIZE}">${symbol(DARK)}</svg>`))
  .ensureAlpha()
  .trim({ background: { r: 0, g: 0, b: 0, alpha: 0 }, threshold: 1 })
  .toBuffer({ resolveWithObject: true })
const art = {
  x: -probe.info.trimOffsetLeft,
  y: -probe.info.trimOffsetTop,
  w: probe.info.width,
  h: probe.info.height,
}
art.cx = art.x + art.w / 2
art.cy = art.y + art.h / 2

// `fill` = fracción del lienzo que ocupa el alto del símbolo; `rx` = radio de esquina del fondo (0 = a sangre).
const iconSvg = (c, { fill, rx = 0, bg = true }) => {
  const s = (fill * SIZE) / art.h
  const place = `translate(${SIZE / 2} ${SIZE / 2}) scale(${s}) translate(${-art.cx} ${-art.cy})`
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${SIZE} ${SIZE}">` +
    (bg ? `<rect width="${SIZE}" height="${SIZE}" rx="${rx}" fill="${c.bg}"/>` : '') +
    `<g transform="${place}">${symbol(c)}</g></svg>`
  )
}

const png = (svg, size, mask) => {
  const img = sharp(Buffer.from(svg), { density: 300 }).resize(size, size)
  return (mask ? img.composite([{ input: mask, blend: 'dest-in' }]) : img).png().toBuffer()
}
const circle = (size) =>
  Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}"><circle cx="${size / 2}" cy="${size / 2}" r="${size / 2}"/></svg>`)

const ROUNDED = { fill: 0.78, rx: 200 } // PWA «any»: esquinas redondeadas
const FULL_BLEED = { fill: 0.62 } // maskable y Android heredado: el sistema recorta; símbolo dentro del 80 % seguro
const APPLE = { fill: 0.7 }

// ---- Web ----
write(
  'public/favicon.svg',
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${SIZE} ${SIZE}">\n` +
    `  <!-- Generado por scripts/generate-brand-assets.mjs desde assets/brand/taper-icono.svg: no editar a mano. -->\n` +
    `  <style>\n    .bg { fill: ${DARK.bg} }\n    .taper { fill: ${DARK.taper} }\n    .vapor { fill: ${DARK.vapor} }\n` +
    `    @media (prefers-color-scheme: light) {\n      .bg { fill: ${LIGHT.bg} }\n      .taper { fill: ${LIGHT.taper} }\n      .vapor { fill: ${LIGHT.vapor} }\n    }\n  </style>\n` +
    `  <rect class="bg" width="${SIZE}" height="${SIZE}" rx="200"/>\n` +
    `  <g transform="translate(${SIZE / 2} ${SIZE / 2}) scale(${(ROUNDED.fill * SIZE) / art.h}) translate(${-art.cx} ${-art.cy})">\n` +
    `    <path class="taper" d="${TAPER}"/>\n` +
    VAPOR.map((d) => `    <path class="vapor" d="${d}"/>\n`).join('') +
    `  </g>\n</svg>\n`,
)

const webIcon = (c, size) => png(iconSvg(c, ROUNDED), size)
for (const size of [64, 192, 512]) write(`public/pwa-${size}x${size}.png`, await webIcon(DARK, size))
write('public/maskable-icon-512x512.png', await png(iconSvg(DARK, FULL_BLEED), 512))
// Silueta blanca sobre transparente, misma geometría que el maskable: icono «monochrome» del manifest
// (cabecera del grupo de notificaciones en Android) y badge de reserva de public/push-handler.js.
write(
  'public/monochrome-icon-512x512.png',
  await png(iconSvg({ taper: '#FFFFFF', vapor: '#FFFFFF' }, { ...FULL_BLEED, bg: false }), 512),
)
write('public/apple-touch-icon-180x180.png', await png(iconSvg(DARK, APPLE), 180))
// Variante clara preparada: ningún navegador usa hoy un icono de manifiesto según el tema.
write('public/pwa-light-512x512.png', await webIcon(LIGHT, 512))
write('public/maskable-icon-light-512x512.png', await png(iconSvg(LIGHT, FULL_BLEED), 512))

// favicon.ico con PNG incrustados (16, 32 y 48 px).
const icoSizes = [16, 32, 48]
const icoPngs = await Promise.all(icoSizes.map((s) => webIcon(DARK, s)))
const head = Buffer.alloc(6 + 16 * icoSizes.length)
head.writeUInt16LE(1, 2)
head.writeUInt16LE(icoSizes.length, 4)
let offset = head.length
icoSizes.forEach((s, i) => {
  const at = 6 + 16 * i
  head.writeUInt8(s, at)
  head.writeUInt8(s, at + 1)
  head.writeUInt16LE(1, at + 4)
  head.writeUInt16LE(32, at + 6)
  head.writeUInt32LE(icoPngs[i].length, at + 8)
  head.writeUInt32LE(offset, at + 12)
  offset += icoPngs[i].length
})
write('public/favicon.ico', Buffer.concat([head, ...icoPngs]))

// ---- Android ----
const res = 'android/app/src/main/res'
const densities = { ldpi: 36, mdpi: 48, hdpi: 72, xhdpi: 96, xxhdpi: 144, xxxhdpi: 192 }
for (const [name, size] of Object.entries(densities)) {
  write(`${res}/mipmap-${name}/ic_launcher.png`, await png(iconSvg(DARK, { fill: 0.7, rx: 200 }), size))
  write(`${res}/mipmap-${name}/ic_launcher_round.png`, await png(iconSvg(DARK, { fill: 0.62 }), size, circle(size)))
}

// Icono adaptativo: lienzo de 108 dp, zona segura de 66 dp. Los colores salen de recursos (values / values-night).
const DP = 108
const dp = (fill) => {
  const s = (fill * DP) / art.h
  return { s, tx: DP / 2 - art.cx * s, ty: DP / 2 - art.cy * s }
}
const vector = (name, { width, height, fill, colors, comment }) => {
  const { s, tx, ty } = dp(fill)
  const paths = [
    [TAPER, colors.taper],
    ...VAPOR.map((d) => [d, colors.vapor]),
  ]
    .map(([d, color]) => `        <path android:fillColor="${color}" android:pathData="${d}" />`)
    .join('\n')
  write(
    `${res}/drawable/${name}.xml`,
    `<?xml version="1.0" encoding="utf-8"?>\n<!-- ${comment} Generado por scripts/generate-brand-assets.mjs: no editar a mano. -->\n` +
      `<vector xmlns:android="http://schemas.android.com/apk/res/android"\n    android:width="${width}dp"\n    android:height="${height}dp"\n` +
      `    android:viewportWidth="${DP}"\n    android:viewportHeight="${DP}">\n    <group\n        android:scaleX="${s.toFixed(5)}"\n        android:scaleY="${s.toFixed(5)}"\n` +
      `        android:translateX="${tx.toFixed(3)}"\n        android:translateY="${ty.toFixed(3)}">\n${paths}\n    </group>\n</vector>\n`,
  )
}
const THEMED = { taper: '@color/ic_launcher_taper', vapor: '@color/ic_launcher_vapor' }
vector('ic_launcher_foreground', { width: DP, height: DP, fill: 0.52, colors: THEMED, comment: 'Primer plano del icono adaptativo: táper y vapor con los colores del tema.' })
vector('ic_launcher_monochrome', {
  width: DP,
  height: DP,
  fill: 0.52,
  colors: { taper: '#FFFFFF', vapor: '#FFFFFF' },
  comment: 'Capa monocroma de los iconos temáticos de Android 13+.',
})
// Icono pequeño de la cabecera que agrupa los avisos (Notices.java): 24 dp, sin el margen de la capa del lanzador.
vector('ic_stat_taper', {
  width: 24,
  height: 24,
  fill: 0.92,
  colors: { taper: '#FFFFFF', vapor: '#FFFFFF' },
  comment: 'Icono pequeño de la cabecera del grupo de avisos: silueta blanca del táper.',
})
vector('splash_symbol', { width: 160, height: 160, fill: 0.9, colors: THEMED, comment: 'Símbolo de la pantalla de arranque (Android 11 y anteriores).' })

// `splash_background` del tema oscuro ya vive en values-night/colors.xml; aquí solo el del tema claro (valor base).
const colorsXml = (c, base = '') =>
  `<?xml version="1.0" encoding="utf-8"?>\n<resources>\n    <!-- Generado por scripts/generate-brand-assets.mjs: no editar a mano. -->\n` +
  `    <color name="ic_launcher_background">${c.bg}</color>\n    <color name="ic_launcher_taper">${c.taper}</color>\n    <color name="ic_launcher_vapor">${c.vapor}</color>\n${base}</resources>\n`
write(`${res}/values/ic_launcher_background.xml`, colorsXml(LIGHT, `    <!-- Fondo de la pantalla de arranque = background de DESIGN.md (oscuro en values-night/colors.xml). -->\n    <color name="splash_background">${LIGHT.bg}</color>\n`))
write(`${res}/values-night/ic_launcher_background.xml`, colorsXml(DARK))

const adaptive =
  `<?xml version="1.0" encoding="utf-8"?>\n<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">\n` +
  `    <background android:drawable="@color/ic_launcher_background"/>\n    <foreground android:drawable="@drawable/ic_launcher_foreground"/>\n` +
  `    <monochrome android:drawable="@drawable/ic_launcher_monochrome"/>\n</adaptive-icon>\n`
write(`${res}/mipmap-anydpi-v26/ic_launcher.xml`, adaptive)
write(`${res}/mipmap-anydpi-v26/ic_launcher_round.xml`, adaptive)

// Pantalla de arranque anterior a Android 12: color del tema con el símbolo centrado (sustituye los PNG por densidad).
write(
  `${res}/drawable/splash.xml`,
  `<?xml version="1.0" encoding="utf-8"?>\n<layer-list xmlns:android="http://schemas.android.com/apk/res/android">\n` +
    `    <item android:drawable="@color/splash_background"/>\n    <item android:drawable="@drawable/splash_symbol" android:gravity="center"/>\n</layer-list>\n`,
)
rmSync(join(root, res, 'drawable/splash.png'), { force: true })
for (const orient of ['port', 'land'])
  for (const d of ['ldpi', 'mdpi', 'hdpi', 'xhdpi', 'xxhdpi', 'xxxhdpi'])
    rmSync(join(root, res, `drawable-${orient}-${d}/splash.png`), { force: true })

console.log('Iconos de Táper generados.')
