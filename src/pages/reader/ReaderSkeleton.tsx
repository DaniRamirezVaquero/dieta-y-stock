import { Bar, SkeletonFrame, SoftBar } from '@/components/Skeleton'
import { MobileFrame } from './mobile/MobileFrame'
import type { ReaderTab } from './readerTabs'
import { mobileSkeleton, TitleSkeleton, wideSkeleton } from './skeletonShapes'
import type { ReaderLayout } from './useReaderLayout'
import { WideFrame } from './wide/WideFrame'

type Props = { layout: ReaderLayout; tab: ReaderTab; onTab: (tab: ReaderTab) => void; onSignOut: () => void }

// La primera carga del lector: la navegación es la real (se puede cambiar de apartado) y pulsa solo lo que depende de datos.
export function ReaderSkeleton({ layout, tab, onTab, onSignOut }: Props) {
  if (layout === 'mobile') {
    return (
      <MobileFrame tab={tab} onTab={(next) => onTab(next)}>
        <SkeletonFrame variant={`reader-${tab}`}>
          <div className="flex min-h-11 flex-col justify-center gap-1.5 pb-2">
            <Bar className="h-4 w-32" />
            <SoftBar className="h-4 w-44" />
          </div>
          <TitleSkeleton />
          <div className="pt-2">{mobileSkeleton(tab)}</div>
        </SkeletonFrame>
      </MobileFrame>
    )
  }
  return (
    <WideFrame layout={layout} tab={tab} onTab={onTab} onSignOut={onSignOut}>
      <SkeletonFrame variant={`reader-${tab}`}>
        <div className="flex flex-col gap-3.5">
          <TitleSkeleton wide />
          {wideSkeleton(tab, layout)}
        </div>
      </SkeletonFrame>
    </WideFrame>
  )
}
