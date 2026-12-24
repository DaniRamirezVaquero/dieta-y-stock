import { useState } from 'react'
import type { ReaderViewProps } from '../readerTabs'
import { ScopePicker } from '../shared/ScopePicker'
import { useReaderLayout } from '../useReaderLayout'
import { CombinedScreen } from './CombinedScreen'
import { DaysScreen } from './DaysScreen'
import { DietScreen } from './DietScreen'
import { EvolutionScreen } from './EvolutionScreen'
import { PhotosScreen } from './PhotosScreen'
import { ResumenScreen } from './ResumenScreen'
import type { DetailMode, Go } from './types'
import { WideFrame } from './WideFrame'

// Fase 59: la vista del nutricionista en tablet (horizontal, la principal, y vertical) y escritorio.
export function ReaderWide({ report, tab, onTab, day, onDay, onScope, photos, onSignOut }: ReaderViewProps) {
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
  const common = { report, go: openDay, scope: <ScopePicker report={report} onScope={onScope} /> }
  const days = { ...common, day, onDay, mode, onMode: setMode }

  return (
    <WideFrame layout={layout} tab={tab} onTab={go} onSignOut={onSignOut}>
      {isDays && layout !== 'landscape' && <CombinedScreen {...days} layout={layout} />}
      {layout === 'landscape' && tab === 'resumen' && <ResumenScreen {...common} onList={openList} />}
      {layout === 'landscape' && tab === 'dias' && <DaysScreen {...days} />}
      {tab === 'evolucion' && <EvolutionScreen report={report} layout={layout} />}
      {tab === 'fotos' && <PhotosScreen report={report} photos={photos} layout={layout} />}
      {tab === 'dieta' && <DietScreen {...common} layout={layout} />}
    </WideFrame>
  )
}
