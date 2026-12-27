import type { ReactNode } from 'react'

// Los ingredientes de un panel: uno por línea, separados por una línea fina y con la cantidad siempre a la derecha.
export function PanelLines({ children }: { children: ReactNode }) {
  return <div className="flex flex-col divide-y divide-border empty:hidden *:py-[5px]">{children}</div>
}
