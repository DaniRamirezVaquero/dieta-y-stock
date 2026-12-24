import type { ReactNode } from 'react'
import type { ReaderTab } from '../readerTabs'
import { BottomTabs } from './BottomTabs'

// Hueco del contenido y barra inferior: los mismos con los datos y con el esqueleto.
export function MobileFrame({ tab, onTab, children }: { tab: ReaderTab; onTab: (tab: ReaderTab) => void; children: ReactNode }) {
  return (
    <div className="mx-auto min-h-dvh w-full max-w-[560px]">
      <main className="flex flex-col gap-2 px-4 pt-[calc(8px+env(safe-area-inset-top))] pb-[calc(84px+env(safe-area-inset-bottom))]">{children}</main>
      <BottomTabs tab={tab} onTab={onTab} />
    </div>
  )
}
