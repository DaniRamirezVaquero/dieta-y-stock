import type { ReactNode } from 'react'
import { Bar, SegmentedSkeleton, SoftBar } from '@/components/Skeleton'
import { cn } from '@/lib/utils'
import type { ReaderTab } from './readerTabs'
import type { ReaderLayout } from './useReaderLayout'

// La forma de cada apartado del lector mientras cargan sus datos: la misma retícula que la pantalla real de ese tamaño.

type WideLayout = Exclude<ReaderLayout, 'mobile'>
const range = (count: number) => Array.from({ length: count }, (_, index) => index)

const Box = ({ className, children }: { className?: string; children: ReactNode }) => (
  <div className={cn('flex min-w-0 flex-col gap-3 rounded-card bg-card p-3.5 shadow-recipiente dark:ring-1 dark:ring-border', className)}>{children}</div>
)

const Lines = ({ rows, height = 'min-h-11' }: { rows: number; height?: string }) => (
  <div className="flex flex-col divide-y divide-border">
    {range(rows).map((row) => (
      <div key={row} className={cn('flex items-center justify-between gap-3', height)}>
        <SoftBar className="h-4 w-2/5" />
        <Bar className="h-5 w-16" />
      </div>
    ))}
  </div>
)

// Días en columnas: barras de kcal y, si se piden, una fila de casillas por comida.
const Columns = ({ days, bars, rows = 0 }: { days: number; bars: string; rows?: number }) => (
  <div className="flex flex-col gap-1.5">
    <div className={cn('flex items-end gap-1.5', bars)}>
      {range(days).map((day) => (
        <SoftBar key={day} className={cn('min-w-0 flex-1', ['h-3/5', 'h-2/5', 'h-4/5', 'h-1/2'][day % 4])} />
      ))}
    </div>
    {range(rows).map((row) => (
      <div key={row} className="flex gap-1.5">
        {range(days).map((day) => (
          <span key={day} className="h-[30px] min-w-0 flex-1 rounded-[9px] bg-secondary" />
        ))}
      </div>
    ))}
  </div>
)

const Chart = ({ className }: { className: string }) => <span className={cn('block rounded-inner bg-secondary', className)} />

const Meals = ({ columns }: { columns: number }) => (
  <div className="flex gap-4">
    {range(columns).map((meal) => (
      <div key={meal} className="flex min-w-0 flex-1 flex-col gap-2">
        <SoftBar className="h-6 w-3/4" />
        <Bar className="h-4 w-full" />
        <Bar className="h-4 w-2/3" />
        <SoftBar className="h-4 w-1/2" />
      </div>
    ))}
  </div>
)

// Titular y contexto de cada apartado.
export const TitleSkeleton = ({ wide = false }: { wide?: boolean }) =>
  wide ? (
    <div className="flex items-start justify-between gap-6">
      <div className="flex min-w-0 flex-1 flex-col gap-2">
        <Bar className="h-7 w-3/5" />
        <Bar className="h-7 w-2/5" />
        <SoftBar className="h-[18px] w-1/3" />
      </div>
      <div className="flex w-[180px] flex-col items-end gap-1.5">
        <Bar className="h-5 w-24" />
        <SoftBar className="h-4 w-36" />
        <SoftBar className="h-4 w-28" />
      </div>
    </div>
  ) : (
    <div className="flex flex-col gap-1.5 pt-1 pb-1">
      <Bar className="h-6 w-11/12" />
      <Bar className="h-6 w-3/5" />
      <SoftBar className="h-4 w-1/2" />
    </div>
  )

const BodyBox = ({ row = false }: { row?: boolean }) => (
  <Box>
    <Bar className="h-5 w-32" />
    {row ? (
      <div className="flex gap-4">
        {range(5).map((item) => (
          <div key={item} className="flex min-w-0 flex-1 flex-col gap-1.5">
            <SoftBar className="h-4 w-3/4" />
            <Bar className="h-6 w-1/2" />
          </div>
        ))}
      </div>
    ) : (
      <Lines rows={5} />
    )}
  </Box>
)

const Photo = ({ className }: { className: string }) => (
  <Box className="p-3">
    <span className={cn('block rounded-inner bg-secondary', className)} />
    <Bar className="h-5 w-20" />
  </Box>
)

// Las dos van sin el titular: en «Fotos» ya está el de verdad mientras se piden.
export function mobileSkeleton(tab: ReaderTab): ReactNode {
  const content: Record<ReaderTab, ReactNode> = {
    resumen: (
      <>
        <Box>
          <Bar className="h-8 w-32" />
          <SoftBar className="h-3 w-full rounded-full" />
          <Lines rows={3} height="min-h-8" />
        </Box>
        <Box>
          <Bar className="h-5 w-24" />
          <Columns days={12} bars="h-28" />
        </Box>
        <Box>
          <Lines rows={2} />
        </Box>
      </>
    ),
    dias: (
      <>
        <SegmentedSkeleton options={2} />
        <Box className="gap-2 p-2">
          {range(9).map((day) => (
            <div key={day} className="flex h-9 items-center gap-1.5">
              <Bar className="h-7 w-7" />
              {range(5).map((meal) => (
                <span key={meal} className="h-9 min-w-0 flex-1 rounded-[9px] bg-secondary" />
              ))}
              <Bar className="h-5 w-10" />
              <SoftBar className="h-5 w-8" />
            </div>
          ))}
        </Box>
      </>
    ),
    evolucion: (
      <>
        <Box>
          <Bar className="h-5 w-28" />
          <Chart className="h-40" />
          <Chart className="h-11" />
        </Box>
        <Box>
          <Lines rows={5} height="min-h-8" />
        </Box>
      </>
    ),
    fotos: (
      <>
        <SegmentedSkeleton options={3} />
        <Box className="p-2.5">
          <div className="grid grid-cols-2 gap-2">
            <Chart className="h-[262px]" />
            <Chart className="h-[262px]" />
          </div>
          <Chart className="h-11" />
          <Chart className="h-11" />
        </Box>
        <Box>
          <Lines rows={4} height="min-h-7" />
        </Box>
      </>
    ),
    dieta: (
      <>
        {range(3).map((card) => (
          <Box key={card}>
            <Bar className="h-5 w-24" />
            <Lines rows={3} height="min-h-8" />
          </Box>
        ))}
      </>
    ),
  }
  return <div className="flex flex-col gap-2">{content[tab]}</div>
}

export function wideSkeleton(tab: ReaderTab, layout: WideLayout): ReactNode {
  const portrait = layout === 'portrait'
  if (tab === 'evolucion') {
    return (
      <div className={cn('grid items-start gap-3.5', portrait ? 'grid-cols-1' : 'grid-cols-[minmax(0,1fr)_304px]')}>
        <Box>
          <Bar className="h-5 w-28" />
          <Chart className="h-[270px]" />
          <Chart className="h-[46px]" />
          <Lines rows={5} height="min-h-8" />
        </Box>
        <Box>
          <Bar className="h-5 w-32" />
          <Lines rows={portrait ? 3 : 7} />
        </Box>
      </div>
    )
  }
  if (tab === 'fotos') {
    return (
      <div className={cn('grid gap-3.5', portrait ? 'grid-cols-2' : 'grid-cols-[minmax(0,1fr)_minmax(0,1fr)_284px]')}>
        <Photo className="h-[480px]" />
        <Photo className="h-[480px]" />
        <Box className={cn(portrait && 'col-span-2')}>
          <Bar className="h-5 w-24" />
          <SegmentedSkeleton options={3} />
          <Lines rows={5} />
        </Box>
      </div>
    )
  }
  if (tab === 'dieta') {
    return (
      <div className="flex flex-col gap-3.5">
        <div className="grid grid-cols-3 gap-3.5">
          {range(3).map((card) => (
            <Box key={card}>
              <Bar className="h-5 w-24" />
              <Lines rows={3} height="min-h-7" />
            </Box>
          ))}
        </div>
        <Box>
          <Bar className="h-5 w-40" />
          <div className={cn('grid gap-1.5', portrait ? 'grid-cols-2' : 'grid-cols-7')}>
            {range(portrait ? 14 : 28).map((cell) => (
              <span key={cell} className={cn('rounded-xl bg-secondary', portrait ? 'h-12' : 'h-[86px]')} />
            ))}
          </div>
        </Box>
      </div>
    )
  }
  if (layout === 'landscape') {
    return tab === 'resumen' ? (
      <div className="flex flex-col gap-3.5">
        <div className="grid grid-cols-1 gap-3.5 min-[1150px]:grid-cols-[276px_minmax(0,1fr)]">
          <BodyBox />
          <Box>
            <Bar className="h-5 w-56" />
            <Columns days={14} bars="h-[210px]" />
            <Chart className="h-20" />
          </Box>
        </div>
        <div className="grid grid-cols-1 gap-3.5 min-[1150px]:grid-cols-[minmax(0,1fr)_380px]">
          <Box>
            <Lines rows={3} />
          </Box>
          <Box>
            <Lines rows={3} />
          </Box>
        </div>
      </div>
    ) : (
      <div className="flex flex-col gap-3.5">
        <Box>
          <Columns days={14} bars="h-[130px]" rows={6} />
        </Box>
        <Box>
          <Bar className="h-5 w-40" />
          <Meals columns={6} />
        </Box>
      </div>
    )
  }
  // Tablet vertical y escritorio: «Resumen» y «Días» son la misma pantalla.
  if (portrait) {
    return (
      <div className="flex flex-col gap-3.5">
        <BodyBox row />
        <Box>
          <Lines rows={12} height="min-h-10" />
        </Box>
        <Box>
          <Bar className="h-5 w-40" />
          <Meals columns={5} />
        </Box>
      </div>
    )
  }
  return (
    <div className="grid grid-cols-[minmax(0,1fr)_316px] items-start gap-3.5">
      <div className="flex min-w-0 flex-col gap-3.5">
        <BodyBox row />
        <Box>
          <Bar className="h-5 w-56" />
          <Columns days={14} bars="h-[150px]" rows={6} />
          <Chart className="h-28" />
        </Box>
      </div>
      <Box>
        <SegmentedSkeleton options={2} />
        <Bar className="h-8 w-28" />
        <Lines rows={9} />
      </Box>
    </div>
  )
}
