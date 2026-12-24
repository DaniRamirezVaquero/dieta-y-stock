import type { ReaderViewProps } from '../readerTabs'
import { Dias } from './Dias'
import { DiaSheet } from './DiaSheet'
import { Dieta } from './Dieta'
import { Evolucion } from './Evolucion'
import { Fotos } from './Fotos'
import { Header } from './Header'
import { MobileFrame } from './MobileFrame'
import { Resumen } from './Resumen'
import { SinDatos } from './SinDatos'

// La vista móvil del nutricionista (fase 59): solo lectura, cinco apartados y la hoja de un día.
export function ReaderMobile({ report, tab, onTab, day, onDay, photos, onSignOut }: ReaderViewProps) {
  const empty = report.measurements.length === 0 && !report.menu && !report.target
  return (
    <>
      <MobileFrame tab={tab} onTab={onTab}>
        <Header report={report} onSignOut={onSignOut} />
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
      </MobileFrame>
      {day && <DiaSheet report={report} day={day} onDay={onDay} />}
    </>
  )
}
