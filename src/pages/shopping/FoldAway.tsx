import type { ReactNode } from 'react'
import { cn } from '@/lib/utils'

// Un pasillo o una tienda que se va con su último producto, o que vuelve con el primero (issue 283): se pliega en
// 220 ms y se abre en 300 ms. En reposo no recorta, para no comerse la sombra de la tarjeta.
export function FoldAway({ out, entering, outClassName, children }: { out: boolean; entering: boolean; outClassName?: string; children: ReactNode }) {
  return (
    <div
      data-out={out ? '' : undefined}
      className={cn(
        'grid grid-cols-[minmax(0,1fr)] [transition:grid-template-rows_220ms_var(--ease-enter),opacity_160ms_ease-out,margin_220ms_var(--ease-enter)] motion-reduce:[transition:opacity_150ms_ease-out]',
        out ? cn('grid-rows-[0fr] opacity-0', outClassName) : 'grid-rows-[1fr]',
        entering && '[transition-duration:300ms,200ms,300ms] starting:grid-rows-[0fr] starting:opacity-0',
      )}
    >
      <div className={cn('min-h-0 min-w-0', (out || entering) && 'overflow-hidden')}>{children}</div>
    </div>
  )
}
