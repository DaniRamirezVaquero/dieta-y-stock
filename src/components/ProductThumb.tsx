import { Package, type LucideIcon } from 'lucide-react'
import { useState } from 'react'
import { thumbnailUrl } from '@/lib/mercadonaFormat'

type ProductThumbProps = {
  url: string | null
  // Lado en px; la foto se pide al doble para pantallas de alta densidad.
  size?: number
  // Qué se dibuja sin foto (o si falla): un icono sobre el recipiente, o nada (listas donde un hueco desalinearía el texto).
  fallback?: 'icon' | 'none'
  // Icono del hueco sin foto (p. ej. el de la tienda del alimento).
  icon?: LucideIcon
}

const DEFAULT_SIZE = 40
const DENSITY = 2
const ICON_RATIO = 0.5
const BOX = 'shrink-0 rounded-inner bg-muted'

// Miniatura de un producto de Mercadona. Sin URL, con URL ajena o si la foto falla (sin red, borrada), deja un icono
// sobre el mismo recipiente (o nada con fallback="none"). alt vacío: el nombre del producto siempre va al lado.
export function ProductThumb({ url, size = DEFAULT_SIZE, fallback = 'icon', icon: Icon = Package }: ProductThumbProps) {
  // Se guarda la URL que falló, no un booleano: al cambiar de producto la foto nueva se vuelve a intentar.
  const [failedSrc, setFailedSrc] = useState<string | null>(null)
  const src = thumbnailUrl(url, size * DENSITY)
  const box = { width: size, height: size }

  if (!src || failedSrc === src) {
    if (fallback === 'none') return null
    return (
      <span aria-hidden data-testid="product-thumb-fallback" style={box} className={`${BOX} flex items-center justify-center`}>
        <Icon strokeWidth={1.9} style={{ width: size * ICON_RATIO, height: size * ICON_RATIO }} className="text-muted-foreground" />
      </span>
    )
  }
  return (
    <img
      src={src}
      alt=""
      loading="lazy"
      decoding="async"
      referrerPolicy="no-referrer"
      width={size}
      height={size}
      onError={() => setFailedSrc(src)}
      className={`${BOX} object-cover`}
    />
  )
}
