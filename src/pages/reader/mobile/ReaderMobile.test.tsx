import { fireEvent, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { addDays } from '@/lib/dates'
import type { ReaderPhoto, ReaderReport } from '@/lib/readerReport'
import { emptyReaderReport, readerReport } from '@/test/readerFixtures'
import type { ReaderTab, ReaderViewProps } from '../readerTabs'
import type { ReaderPhotosState } from '../useReaderPhotos'
import { ReaderMobile } from './ReaderMobile'

const idle: ReaderPhotosState = { status: 'idle', photos: [], reload: () => {} }

type Extra = Partial<ReaderViewProps> & { start?: ReaderTab }

function Harness({ start = 'resumen', ...props }: Extra) {
  const [tab, setTab] = useState<ReaderTab>(start)
  const [day, setDay] = useState<string | null>(null)
  return (
    <ReaderMobile
      report={readerReport()}
      access={{ linkId: 'l1', personName: 'Usuario 1', active: true }}
      email="nutri@demo.test"
      photos={idle}
      onSignOut={() => {}}
      {...props}
      tab={tab}
      onTab={setTab}
      day={day}
      onDay={setDay}
    />
  )
}

const show = (props: Extra = {}) => render(<Harness {...props} />)
const goTo = (name: string) => userEvent.click(within(screen.getByRole('navigation', { name: 'Secciones' })).getByRole('button', { name }))
const oneHeading = () => {
  expect(screen.getAllByRole('main')).toHaveLength(1)
  expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1)
}

describe('ReaderMobile', () => {
  it('recorre los cinco apartados y marca el actual', async () => {
    show()
    oneHeading()
    expect(screen.getByRole('heading', { level: 1 }).textContent).toContain('Ha bajado')
    for (const name of ['Días', 'Evolución', 'Fotos', 'Dieta', 'Resumen']) {
      await goTo(name)
      oneHeading()
      expect(screen.getByRole('button', { name, current: 'page' })).toBeTruthy()
    }
  })

  it('abre un día, pasa al siguiente y lo cierra', async () => {
    show({ start: 'dias' })
    await userEvent.click(screen.getByRole('button', { name: /^Jueves 10 de diciembre\. Desayuno: según el plan.*Merienda: cambiada/ }))
    const sheet = screen.getByRole('dialog')
    expect(within(sheet).getByText('Café con leche y galletas')).toBeTruthy()
    await userEvent.click(within(sheet).getByRole('button', { name: /Día siguiente/ }))
    expect(within(sheet).getByRole('heading', { name: 'Viernes 11 de diciembre' })).toBeTruthy()
    expect(within(sheet).getByText(/≈ 980 kcal/)).toBeTruthy()
    await userEvent.click(within(sheet).getByRole('button', { name: 'Cerrar' }))
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('cierra la hoja con Escape y al tocar fuera', async () => {
    show({ start: 'dias' })
    const open = () => userEvent.click(screen.getByRole('button', { name: /^Jueves 10/ }))
    await open()
    fireEvent(screen.getByRole('dialog'), new Event('cancel', { cancelable: true }))
    expect(screen.queryByRole('dialog')).toBeNull()
    await open()
    fireEvent.click(screen.getByRole('dialog'))
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('en un día a medias no compara con el objetivo', async () => {
    show({ start: 'dias' })
    await userEvent.click(screen.getByRole('button', { name: /^Martes 15 de diciembre.*Cena: sin registrar/ }))
    const sheet = screen.getByRole('dialog')
    expect(within(sheet).getByText('Día incompleto: falta la cena por registrar')).toBeTruthy()
    expect(within(sheet).queryByText(/por (encima|debajo)/)).toBeNull()
  })

  it('lista lo que se salió del plan', async () => {
    show({ start: 'dias' })
    await userEvent.click(screen.getByRole('button', { name: /^Las \d+ fuera del plan$/ }))
    await userEvent.click(screen.getByRole('button', { name: /Hamburguesa con patatas/ }))
    expect(screen.getByRole('dialog')).toBeTruthy()
  })

  it('avisa si no hay visita marcada', () => {
    const report = readerReport()
    show({ report: { ...report, period: { ...report.period!, since: 'diet' } } })
    expect(screen.getByText(/Aún no hay ninguna visita marcada/)).toBeTruthy()
  })

  it('con solo pesajes dice de dónde sale el peso', () => {
    const report = readerReport()
    show({ report: { ...report, measurements: report.measurements.filter((item) => item.source === 'health_connect') } })
    expect(screen.getByText(/pesajes de casa/)).toBeTruthy()
    expect(screen.queryByText('% graso')).toBeNull()
  })

  it('aguanta 28 días con cinco comidas y avisa del límite de detalle', async () => {
    const base = readerReport()
    const days = Array.from({ length: 28 }, (_, index) => ({ ...base.days[index % 14], date: addDays('2026-11-26', index) }))
    const report: ReaderReport = { ...base, days, period: { from: '2026-11-12', to: '2026-12-23', since: 'visit', detailFrom: '2026-11-26' } }
    show({ report })
    expect(screen.getByText(/Comidas de los últimos 28 días/)).toBeTruthy()
    await userEvent.click(screen.getByRole('button', { name: 'Ver los 28 días' }))
    expect(screen.getAllByRole('button', { name: /Ver qué comió$/ })).toHaveLength(28)
  })

  it('sin días ni periodo sigue en pie', async () => {
    show({ report: readerReport({ days: [], period: null }) })
    oneHeading()
    await goTo('Días')
    expect(screen.getByRole('heading', { level: 1, name: 'Aún no hay días que mostrar' })).toBeTruthy()
  })

  it('sin medidas, dieta ni objetivo explica cada apartado', async () => {
    show({ report: emptyReaderReport() })
    expect(screen.getByRole('heading', { level: 1, name: 'Aún no hay medidas ni dieta' })).toBeTruthy()
    expect(screen.getByText('Ninguna todavía')).toBeTruthy()
    await goTo('Dieta')
    expect(screen.getByRole('heading', { level: 1, name: 'Aún no ha importado ninguna dieta' })).toBeTruthy()
  })

  it('en Evolución cambia de medida y detalla una dieta', async () => {
    show({ start: 'evolucion' })
    await userEvent.click(screen.getByRole('button', { name: /^Cintura/ }))
    expect(screen.getByRole('img', { name: /^Cintura/ })).toBeTruthy()
    await userEvent.click(screen.getByRole('button', { name: /^Dieta segunda quincena/ }))
    expect(screen.getByText('Dieta segunda quincena de diciembre')).toBeTruthy()
  })

  it('una dieta sin datos se pinta con guiones', () => {
    const report = readerReport()
    const diets = [{ ...report.diets[0], from: '2027-01-01', to: null, meals: 0, onPlan: 0 }]
    show({ start: 'evolucion', report: { ...report, diets } })
    expect(screen.getByRole('button', { name: /sin cambio de peso medido, sin comidas apuntadas/ })).toBeTruthy()
  })

  it('en Dieta muestra el menú y abre el día, sin desbordar nombres largos', async () => {
    const report = readerReport()
    const long = 'Plato'.repeat(16)
    const menu = { ...report.menu!, weeks: 4 as const, meals: report.menu!.meals.map((item) => ({ ...item, week: 3 as const, options: [long] })) }
    show({ start: 'dieta', report: { ...report, menu } })
    await userEvent.click(screen.getByRole('button', { name: 'Sem. 3' }))
    expect(screen.getAllByText(long)[0].className).toContain('overflow-wrap:anywhere')
  })

  it('con la dieta igual todos los días solo pinta tarjetas', () => {
    const report = readerReport()
    show({ start: 'dieta', report: { ...report, menu: { ...report.menu!, meals: [] } } })
    expect(screen.getByRole('heading', { level: 2, name: 'Almuerzo' })).toBeTruthy()
    expect(screen.queryByRole('group', { name: 'Semana del menú' })).toBeNull()
  })

  it('abre la hoja de solo lectura y cierra la sesión', async () => {
    const onSignOut = vi.fn()
    show({ onSignOut })
    await userEvent.click(screen.getByRole('button', { name: 'Solo lectura' }))
    const sheet = screen.getByRole('dialog', { name: 'Solo lectura' })
    expect(within(sheet).getByText('nutri@demo.test')).toBeTruthy()
    await userEvent.click(within(sheet).getByRole('button', { name: 'Cerrar sesión' }))
    expect(onSignOut).toHaveBeenCalledOnce()
  })
})

const photo = (day: string, pose: ReaderPhoto['pose']): ReaderPhoto => ({ day, pose, url: `https://x.test/${day}-${pose}.jpg` })
const PHOTOS = [photo('2026-10-01', 'front'), photo('2026-12-10', 'front'), photo('2026-10-01', 'side')]
const ready = (photos: ReaderPhoto[], reload = () => {}): ReaderPhotosState => ({ status: 'ready', photos, reload })

describe('ReaderMobile, fotos', () => {
  it('cargando, con fallo y sin fotos', async () => {
    const reload = vi.fn()
    const { unmount } = show({ start: 'fotos', photos: { status: 'loading', photos: [], reload } })
    expect(screen.getByRole('status').textContent).toContain('Cargando')
    unmount()
    const failed = show({ start: 'fotos', photos: { status: 'failed', photos: [], reload } })
    await userEvent.click(screen.getByRole('button', { name: 'Reintentar' }))
    expect(reload).toHaveBeenCalledOnce()
    failed.unmount()
    show({ start: 'fotos', report: readerReport({ photoCount: 0 }) })
    expect(screen.getByRole('heading', { level: 1, name: 'Aún no hay fotos' })).toBeTruthy()
  })

  it('compara dos fechas y avisa de la postura que falta', async () => {
    show({ start: 'fotos', photos: ready(PHOTOS) })
    expect(screen.getByRole('heading', { level: 1 }).textContent).toContain('kg')
    expect(screen.getAllByRole('img')).toHaveLength(2)
    await userEvent.click(screen.getByRole('button', { name: 'Perfil' }))
    expect(screen.getByText('Sin foto de perfil ese día')).toBeTruthy()
    await userEvent.click(within(screen.getByRole('group', { name: 'Antes' })).getByRole('button', { name: '10 dic' }))
    expect(screen.getByText('Las dos fotos son del mismo día')).toBeTruthy()
  })

  it('con una sola fecha no compara', () => {
    show({ start: 'fotos', photos: ready([photo('2026-10-01', 'front')]) })
    expect(screen.getByRole('heading', { level: 1, name: 'Solo hay fotos de un día' })).toBeTruthy()
    expect(screen.queryByRole('group', { name: 'Antes' })).toBeNull()
  })

  it('pide direcciones nuevas una sola vez', () => {
    const reload = vi.fn()
    show({ start: 'fotos', photos: ready(PHOTOS, reload) })
    const [first, second] = screen.getAllByRole('img')
    fireEvent.error(first)
    fireEvent.error(second)
    expect(reload).toHaveBeenCalledOnce()
    expect(screen.getByText('No se ha podido cargar la foto')).toBeTruthy()
  })
})
