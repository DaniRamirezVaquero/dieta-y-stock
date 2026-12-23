// Genera los iconos de cada tipo de aviso (public/notifications/): `<tipo>.png` en color para el cuerpo del aviso y
// `<tipo>-badge.png`, silueta blanca sobre transparente (Android solo usa su canal alfa) para la barra de estado.
// Iconos de Lucide; los colores son los de CHANNEL_COLOR (supabase/functions/_shared/notifications.ts).
// Uso: node scripts/generate-notification-icons.mjs
import { mkdirSync } from 'node:fs'
import { Check, CookingPot, CupSoda, Scale, ShoppingCart, Snowflake } from 'lucide-react'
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
}
const OUT = new URL('../public/notifications/', import.meta.url)

// El glifo de Lucide (24×24) centrado en un lienzo de `size`, ocupando `glyph` píxeles.
function svg(Icon, size, glyph, background) {
  const offset = (size - glyph) / 2
  const inner = renderToStaticMarkup(createElement(Icon, { size: glyph, color: '#FFFFFF', x: offset, y: offset }))
  const circle = background ? `<circle cx="${size / 2}" cy="${size / 2}" r="${size / 2}" fill="${background}"/>` : ''
  return Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}">${circle}${inner}</svg>`)
}

mkdirSync(OUT, { recursive: true })
for (const [name, [Icon, color]] of Object.entries(ICONS)) {
  await sharp(svg(Icon, 192, 112, color)).png().toFile(new URL(`${name}.png`, OUT).pathname)
  await sharp(svg(Icon, 96, 80, null)).png().toFile(new URL(`${name}-badge.png`, OUT).pathname)
}
