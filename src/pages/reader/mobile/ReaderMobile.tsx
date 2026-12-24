import type { ReaderViewProps } from '../readerTabs'
import { BottomTabs } from './BottomTabs'
import { Dias } from './Dias'
import { DiaSheet } from './DiaSheet'
import { Dieta } from './Dieta'
import { Evolucion } from './Evolucion'
import { Fotos } from './Fotos'
import { Header } from './Header'
import { Resumen } from './Resumen'
import { SinDatos } from './SinDatos'

// La vista móvil del nutricionista (fase 59): solo lectura, cinco apartados y la hoja de un día.
export function ReaderMobile({ report, email, tab, onTab, day, onDay, photos, onSignOut }: ReaderViewProps) {
  const empty = report.measurements.length === 0 && !report.menu && !report.target
  return (
    <div className="mx-auto min-h-dvh w-full max-w-[560px]">
      <main className="flex flex-col gap-2 px-4 pt-[calc(8px+env(safe-area-inset-top))] pb-[calc(84px+env(safe-area-inset-bottom))]">
        <Header report={report} email={email} onSignOut={onSignOut} />
        {empty ? (
          <SinDatos tab={tab} name={report.person.name} />
        ) : (
          <>
            {tab === 'resumen' && <Resumen report={report} onSeeDays={() => onTab('dias')} />}
            {tab === 'dias' && <Dias report={report} onDay={onDay} />}
            {tab === 'evolucion' && <Evolucion report={report} />}
            {tab === 'fotos' && <Fotos report={report} photos={photos} />}
            {tab === 'dieta' && <Dieta report={report} onDay={onDay} />}
          </>
        )}
      </main>
      <BottomTabs tab={tab} onTab={onTab} />
      {day && <DiaSheet report={report} day={day} onDay={onDay} />}
    </div>
  )
}
