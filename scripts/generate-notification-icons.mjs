// Genera los iconos de cada tipo de aviso (public/notifications/): `<tipo>.png` en color para el cuerpo del aviso y
// `<tipo>-badge.png`, silueta blanca sobre transparente (Android solo usa su canal alfa) para la barra de estado.
// Iconos de Lucide; los colores son los de CHANNEL_COLOR (supabase/functions/_shared/notifications.ts).
// También genera los iconos pequeños del APK (android/.../drawable/ic_stat_<tipo>.xml), que pinta Notices.java.
// Uso: node scripts/generate-notification-icons.mjs
import { mkdirSync, writeFileSync } from 'node:fs'
import { Check, CookingPot, CupSoda, Scale, ShoppingCart, Snowflake, TrendingUp } from 'lucide-react'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import sharp from 'sharp'

const ICONS = {
  thaw: [Snowflake, '#3A86C8'],
  cooking: [CookingPot, '#E07B39'],
  missing: [ShoppingCart, '#2F7D4F'],
  auto: [Check, '#2F7D4F'],
  shake: [CupSoda, '#8B5CF6'],
  weigh: [Scale, '#2F7D4F'],
  progress: [TrendingUp, '#2F7D4F'],
}
const OUT = new URL('../public/notifications/', import.meta.url)

// El glifo de Lucide (24×24) centrado en un lienzo de `size`, ocupando `glyph` píxeles.
function svg(Icon, size, glyph, background) {
  const offset = (size - glyph) / 2
  const inner = renderToStaticMarkup(createElement(Icon, { size: glyph, color: '#FFFFFF', x: offset, y: offset }))
  const circle = background ? `<circle cx="${size / 2}" cy="${size / 2}" r="${size / 2}" fill="${background}"/>` : ''
  return Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}">${circle}${inner}</svg>`)
}

const DRAWABLE = new URL('../android/app/src/main/res/drawable/', import.meta.url)

// Las formas de Lucide (path, circle, rect, line, polyline) como pathData de un vector de Android.
function pathData(tag, a) {
  const n = (name) => Number(a[name] ?? 0)
  if (tag === 'path') return a.d
  if (tag === 'line') return `M${n('x1')},${n('y1')}L${n('x2')},${n('y2')}`
  if (tag === 'polyline') return `M${a.points.trim().split(/\s+/).join(' L')}`
  if (tag === 'circle') {
    const r = n('r')
    return `M${n('cx') - r},${n('cy')}a${r},${r} 0 1,0 ${2 * r},0a${r},${r} 0 1,0 ${-2 * r},0`
  }
  if (tag === 'rect') {
    const r = n('rx')
    const [x, y, w, h] = [n('x'), n('y'), n('width'), n('height')]
    return `M${x + r},${y}h${w - 2 * r}a${r},${r} 0 0 1 ${r},${r}v${h - 2 * r}a${r},${r} 0 0 1 ${-r},${r}h${2 * r - w}a${r},${r} 0 0 1 ${-r},${-r}v${2 * r - h}a${r},${r} 0 0 1 ${r},${-r}z`
  }
  throw new Error(`Forma de icono sin convertir: ${tag}`)
}

function vector(Icon) {
  const markup = renderToStaticMarkup(createElement(Icon))
  const paths = [...markup.matchAll(/<(path|circle|rect|line|polyline) ([^>]*?)\/?>/g)].map(([, tag, attrs]) => {
    const a = Object.fromEntries([...attrs.matchAll(/([\w-]+)="([^"]*)"/g)].map(([, k, v]) => [k, v]))
    return `    <path\n        android:strokeColor="#FFFFFFFF"\n        android:strokeWidth="2"\n        android:strokeLineCap="round"\n        android:strokeLineJoin="round"\n        android:pathData="${pathData(tag, a)}" />`
  })
  return `<?xml version="1.0" encoding="utf-8"?>\n<!-- Generado por scripts/generate-notification-icons.mjs: no editar a mano. -->\n<vector xmlns:android="http://schemas.android.com/apk/res/android"\n    android:width="24dp"\n    android:height="24dp"\n    android:viewportWidth="24"\n    android:viewportHeight="24">\n${paths.join('\n')}\n</vector>\n`
}

mkdirSync(OUT, { recursive: true })
for (const [name, [Icon]] of Object.entries(ICONS)) writeFileSync(new URL(`ic_stat_${name}.xml`, DRAWABLE), vector(Icon))
for (const [name, [Icon, color]] of Object.entries(ICONS)) {
  await sharp(svg(Icon, 192, 112, color)).png().toFile(new URL(`${name}.png`, OUT).pathname)
  await sharp(svg(Icon, 96, 80, null)).png().toFile(new URL(`${name}-badge.png`, OUT).pathname)
}
