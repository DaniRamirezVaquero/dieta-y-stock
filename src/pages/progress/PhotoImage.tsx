import { useEffect, useState } from 'react'
import { signedUrls } from '@/lib/progressPhotosData'
import { cn } from '@/lib/utils'

type PhotoImageProps = { path: string; alt: string; className?: string }

// Una foto privada: pide su dirección firmada al montarse. Mientras llega (o si no hay) deja el hueco tintado.
export function PhotoImage({ path, alt, className }: PhotoImageProps) {
  const [url, setUrl] = useState<string | null>(null)
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    let ignore = false
    void signedUrls([path]).then((urls) => {
      if (ignore) return
      const found = urls.get(path)
      if (found) setUrl(found)
      else setFailed(true)
    })
    return () => {
      ignore = true
    }
  }, [path])
  return (
    <span className={cn('flex items-center justify-center overflow-hidden bg-secondary text-label font-normal text-muted-foreground dark:bg-border', className)}>
      {url && !failed ? (
        <img src={url} alt={alt} className="size-full object-cover" loading="lazy" onError={() => setFailed(true)} />
      ) : (
        <span role={failed ? 'img' : undefined} aria-label={failed ? `${alt} (no disponible)` : undefined} aria-hidden={failed ? undefined : true}>
          {failed ? 'Sin imagen' : ''}
        </span>
      )}
    </span>
  )
}
