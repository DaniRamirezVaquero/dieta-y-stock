import type { ReactNode } from 'react'
import type { ReaderTab } from '../readerTabs'
import type { ReaderLayout } from '../useReaderLayout'
import { Nav } from './Nav'

type Props = { layout: Exclude<ReaderLayout, 'mobile'>; tab: ReaderTab; onTab: (tab: ReaderTab) => void; onSignOut: () => void; children: ReactNode }

// Navegación y hueco del contenido: los mismos con los datos y con el esqueleto, para que nada salte al cargar.
export function WideFrame({ layout, tab, onTab, onSignOut, children }: Props) {
  const nav = <Nav layout={layout} tab={tab} onTab={(next) => onTab(next)} onSignOut={onSignOut} />
  return (
    <div className="flex min-h-dvh bg-background">
      {layout !== 'portrait' && nav}
      <main className={`flex min-w-0 flex-1 flex-col gap-3.5 pt-[18px] ${layout === 'portrait' ? 'px-5 pb-24' : layout === 'desktop' ? 'px-6 pb-5' : 'px-[18px] pb-4'}`}>{children}</main>
      {layout === 'portrait' && nav}
    </div>
  )
}
