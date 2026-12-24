import { useState } from 'react'
import type { ReaderViewProps } from '../readerTabs'
import { useReaderLayout } from '../useReaderLayout'
import { CombinedScreen } from './CombinedScreen'
import { DaysScreen } from './DaysScreen'
import { DietScreen } from './DietScreen'
import { EvolutionScreen } from './EvolutionScreen'
import { Nav } from './Nav'
import { PhotosScreen } from './PhotosScreen'
import { ResumenScreen } from './ResumenScreen'
import type { DetailMode, Go } from './types'

// Fase 59: la vista del nutricionista en tablet (horizontal, la principal, y vertical) y escritorio.
export function ReaderWide({ report, email, tab, onTab, day, onDay, photos, onSignOut }: ReaderViewProps) {
  const size = useReaderLayout()
  const layout = size === 'mobile' ? 'portrait' : size
  const [mode, setMode] = useState<DetailMode>('day')
  const go: Go = onTab
  // Al ir a un día concreto se enseña ese día, no la lista.
  const openDay: Go = (next, date) => {
    if (date) setMode('day')
    go(next, date)
  }
  const openList = () => {
    setMode('list')
    go('dias')
  }
  const isDays = tab === 'resumen' || tab === 'dias'
  const common = { report, go: openDay }
  const days = { ...common, day, onDay, mode, onMode: setMode }

  return (
    <div className="flex min-h-dvh bg-background">
      {layout !== 'portrait' && <Nav layout={layout} tab={tab} onTab={(next) => go(next)} email={email} personName={report.person.name} onSignOut={onSignOut} />}
      <main className={`flex min-w-0 flex-1 flex-col gap-3.5 pt-[18px] ${layout === 'portrait' ? 'px-5 pb-24' : layout === 'desktop' ? 'px-6 pb-5' : 'px-[18px] pb-4'}`}>
        {isDays && layout !== 'landscape' && <CombinedScreen {...days} layout={layout} />}
        {layout === 'landscape' && tab === 'resumen' && <ResumenScreen {...common} onList={openList} />}
        {layout === 'landscape' && tab === 'dias' && <DaysScreen {...days} />}
        {tab === 'evolucion' && <EvolutionScreen report={report} layout={layout} />}
        {tab === 'fotos' && <PhotosScreen report={report} photos={photos} layout={layout} />}
        {tab === 'dieta' && <DietScreen {...common} layout={layout} />}
      </main>
      {layout === 'portrait' && <Nav layout={layout} tab={tab} onTab={(next) => go(next)} email={email} personName={report.person.name} onSignOut={onSignOut} />}
    </div>
  )
}
