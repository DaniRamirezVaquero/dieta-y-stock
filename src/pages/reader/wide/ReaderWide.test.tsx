import { act, render, screen, within, fireEvent } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { addDays } from '@/lib/dates'
import type { ReaderReport } from '@/lib/readerReport'
import { emptyReaderReport, readerReport } from '@/test/readerFixtures'
import type { ReaderTab } from '../readerTabs'
import type { ReaderPhotosState } from '../useReaderPhotos'
import { ReaderWide } from './ReaderWide'

const IDLE: ReaderPhotosState = { status: 'idle', photos: [], reload: () => {} }
const WIDTHS = { portrait: 834, landscape: 1194, desktop: 1440 } as const

type Options = { report?: ReaderReport; width?: number; tab?: ReaderTab; photos?: ReaderPhotosState; onSignOut?: () => void }

// Imita a ReaderPage: la pestaña y el día viven fuera de la vista.
function Harness({ report, initial, photos, onSignOut, log }: { report: ReaderReport; initial: ReaderTab; photos: ReaderPhotosState; onSignOut: () => void; log: (value: string) => void }) {
  const [tab, setTab] = useState<ReaderTab>(initial)
  const [day, setDay] = useState<string | null>(null)
  return (
    <ReaderWide
      report={report}
      access={{ linkId: 'l', personName: 'Usuario 1', active: true }}
      tab={tab}
      onTab={(next: ReaderTab, target?: string) => {
        log(`${next} ${target ?? ''}`.trim())
        setTab(next)
        setDay(target ?? null)
      }}
      day={day}
      onDay={setDay}
      onScope={vi.fn()}
      photos={photos}
      onSignOut={onSignOut}
    />
  )
}

function view({ report = readerReport(), width = WIDTHS.landscape, tab = 'resumen', photos = IDLE, onSignOut = () => {} }: Options = {}) {
  window.innerWidth = width
  const log = vi.fn()
  const result = render(<Harness report={report} initial={tab} photos={photos} onSignOut={onSignOut} log={log} />)
  return { ...result, log }
}

const nav = () => within(screen.getByRole('navigation', { name: 'Secciones' }))
const heading = () => screen.getByRole('heading', { level: 1 }).textContent
const dayButton = (name: RegExp) => screen.getAllByRole('button', { name })[0]

afterEach(() => {
  window.innerWidth = 1024
})

describe('tablet horizontal', () => {
  it('tiene los cinco apartados y el resumen con sus piezas', () => {
    view()
    for (const name of ['Resumen', 'Días', 'Evolución', 'Fotos', 'Dieta']) expect(nav().getByRole('button', { name })).toBeInTheDocument()
    expect(nav().getByRole('button', { name: 'Resumen' })).toHaveAttribute('aria-current', 'page')
    expect(screen.getAllByRole('main')).toHaveLength(1)
    expect(heading()).toContain('Ha bajado')
    expect(screen.getByText('Qué ha cambiado en su cuerpo')).toBeInTheDocument()
    expect(screen.getByText('Comidas, kcal y peso, día a día')).toBeInTheDocument()
    expect(screen.getByRole('img', { name: /^Peso: de/ })).toBeInTheDocument()
    expect(screen.getByText('Lo que más sumó fuera de la dieta')).toBeInTheDocument()
    expect(screen.getByText(/El fin de semana/)).toBeInTheDocument()
  })

  it('tocar un día en el resumen lleva a Días con ese día', async () => {
    const { log } = view()
    await userEvent.click(dayButton(/^Jueves 10 de diciembre/))
    expect(log).toHaveBeenCalledWith('dias 2026-12-10')
    expect(screen.getByRole('heading', { name: 'Jueves 10 de diciembre' })).toBeInTheDocument()
    expect(screen.getByText('Café con leche y galletas')).toBeInTheDocument()
    expect(screen.getByText('Tocaba: yogur con fruta')).toBeInTheDocument()
  })

  it('en Días se elige un día, se ve a medias y se pasa a la lista de fuera del plan', async () => {
    view({ tab: 'dias' })
    await userEvent.click(dayButton(/^Martes 15 de diciembre/))
    expect(dayButton(/^Martes 15 de diciembre/)).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByText(/Día incompleto: falta la cena por registrar, sin comparar/)).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: /fuera del plan$/ }))
    expect(screen.getByRole('heading', { name: 'Cambiadas, fuera, libres y extras' })).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: /Cocido completo/ }))
    expect(screen.getByRole('heading', { name: 'Domingo 13 de diciembre' })).toBeInTheDocument()
  })

  it('«Ver las N» abre la lista en Días', async () => {
    view()
    await userEvent.click(screen.getByRole('button', { name: /^Ver las \d+/ }))
    expect(screen.getByRole('heading', { name: 'Cambiadas, fuera, libres y extras' })).toBeInTheDocument()
  })

  it('en Evolución se elige una medida y una dieta', async () => {
    view({ tab: 'evolucion' })
    expect(screen.getByRole('img', { name: /^Peso: de/ })).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: /^Cintura/ }))
    expect(screen.getByRole('img', { name: /^Cintura: de/ })).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: /^Dieta 2,/ }))
    expect(screen.getByRole('heading', { name: 'Dieta 2' })).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Ver todo el periodo' }))
    expect(screen.getByRole('heading', { name: 'Las 12 semanas' })).toBeInTheDocument()
  })

  it('la dieta enseña tarjetas y semanas, y un plato lleva a su día', async () => {
    view({ tab: 'dieta' })
    expect(screen.getByRole('group', { name: 'Semana 1' })).toBeInTheDocument()
    expect(screen.getByRole('group', { name: 'Semana 2' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Merienda' })).toBeInTheDocument()
    await userEvent.click(dayButton(/^Almuerzo del jueves/))
    expect(screen.getByRole('navigation', { name: 'Secciones' })).toBeInTheDocument()
    expect(nav().getByRole('button', { name: 'Días' })).toHaveAttribute('aria-current', 'page')
  })

  it('la cuenta se abre, se cierra con Escape y deja cerrar sesión', async () => {
    const onSignOut = vi.fn()
    view({ onSignOut })
    const button = screen.getByRole('button', { name: 'Solo lectura' })
    await userEvent.click(button)
    expect(screen.getByRole('region', { name: 'Tu cuenta' })).toBeInTheDocument()
    await userEvent.keyboard('{Escape}')
    expect(screen.queryByRole('region', { name: 'Tu cuenta' })).not.toBeInTheDocument()
    await userEvent.click(button)
    await userEvent.click(screen.getByRole('button', { name: 'Cerrar sesión' }))
    expect(onSignOut).toHaveBeenCalled()
  })

  it('cambia de tamaño sin recargar', () => {
    view()
    act(() => {
      window.innerWidth = WIDTHS.portrait
      fireEvent(window, new Event('resize'))
    })
    expect(nav().queryByRole('button', { name: 'Días' })).not.toBeInTheDocument()
  })
})

describe.each(['portrait', 'desktop'] as const)('%s', (size) => {
  it('junta Resumen y Días en cuatro entradas', async () => {
    view({ width: WIDTHS[size], tab: 'dias' })
    expect(nav().queryByRole('button', { name: 'Días' })).not.toBeInTheDocument()
    expect(nav().getByRole('button', { name: 'Resumen' })).toHaveAttribute('aria-current', 'page')
    expect(screen.getByRole('region', { name: 'Qué ha cambiado en su cuerpo' })).toBeInTheDocument()
    await userEvent.click(dayButton(/^Viernes 11 de diciembre/))
    expect(screen.getByRole('heading', { name: 'Viernes 11 de diciembre' })).toBeInTheDocument()
    expect(screen.getAllByText('Hamburguesa con patatas').length).toBeGreaterThan(0)
  })

  it('pinta evolución, fotos y dieta', async () => {
    view({ width: WIDTHS[size], tab: 'evolucion' })
    expect(screen.getByRole('table')).toBeInTheDocument()
    await userEvent.click(nav().getByRole('button', { name: 'Fotos' }))
    expect(screen.getByRole('status')).toHaveAttribute('aria-label', 'Cargando…')
    await userEvent.click(nav().getByRole('button', { name: 'Dieta' }))
    expect(screen.getByRole('group', { name: 'Semana 2' })).toBeInTheDocument()
  })
})

it('en escritorio se cierra sesión desde la barra lateral y se ve la lista', async () => {
  const onSignOut = vi.fn()
  view({ width: WIDTHS.desktop, onSignOut })
  await userEvent.click(screen.getByRole('button', { name: /fuera del plan$/ }))
  expect(screen.getByRole('heading', { name: 'Cambiadas, fuera, libres y extras' })).toBeInTheDocument()
  await userEvent.click(screen.getByRole('button', { name: 'Cerrar sesión' }))
  expect(onSignOut).toHaveBeenCalled()
})

describe('casos límite', () => {
  it('sin visita lo dice y cuenta desde la dieta', () => {
    const base = readerReport()
    view({ report: readerReport({ visitFrom: null, period: { ...base.period!, since: 'diet' } }) })
    expect(screen.getByText(/Cuando Usuario 1 marque una al apuntar sus medidas/)).toBeInTheDocument()
  })

  it('sin otra medida completa, solo el peso de los pesajes', () => {
    const base = readerReport()
    view({ report: readerReport({ measurements: base.measurements.filter((item) => item.source === 'health_connect') }) })
    expect(screen.getByText(/sale de los pesajes de casa/)).toBeInTheDocument()
  })

  it.each(Object.values(WIDTHS))('sin datos (%i px) enseña estados vacíos', async (width) => {
    view({ report: emptyReaderReport(), width })
    expect(screen.getByRole('heading', { level: 1 })).toBeInTheDocument()
    expect(screen.getByText(/Aún no hay (medidas ni dieta|días que mostrar)/)).toBeInTheDocument()
    await userEvent.click(nav().getByRole('button', { name: 'Evolución' }))
    expect(screen.getByRole('heading', { name: 'Aún no hay medidas' })).toBeInTheDocument()
    await userEvent.click(nav().getByRole('button', { name: 'Fotos' }))
    expect(screen.getByRole('heading', { name: 'Aún no hay fotos' })).toBeInTheDocument()
    await userEvent.click(nav().getByRole('button', { name: 'Dieta' }))
    expect(screen.getByRole('heading', { name: 'Aún no ha importado ninguna dieta' })).toBeInTheDocument()
  })

  it('sin datos, Días en horizontal', () => {
    view({ report: emptyReaderReport(), tab: 'dias' })
    expect(screen.getByRole('heading', { name: 'Aún no hay días que mostrar' })).toBeInTheDocument()
  })

  it.each(Object.values(WIDTHS))('28 días con un día sin plan y sin período (%i px)', (width) => {
    const base = readerReport()
    const days = Array.from({ length: 28 }, (_, index) => ({ ...base.days[index % 14], date: addDays('2026-11-26', index) }))
    days[27] = { ...days[27], meals: [{ meal: 'lunch', state: 'none', planned: null, eaten: null, macros: null, approx: false }], extras: [], eaten: null, target: null }
    view({ report: readerReport({ days, period: { from: '2026-10-01', to: '2026-12-23', since: 'visit', ended: false, detailFrom: '2026-11-26' } }), width })
    expect(screen.getByText(/Comidas de los últimos 28 días/)).toBeInTheDocument()
    expect(screen.getAllByRole('button', { name: /de (noviembre|diciembre):/ })).toHaveLength(28)
  })

  it('con dieta igual todos los días solo hay tarjetas, y los bloques sin cifras ponen «–»', async () => {
    const base = readerReport()
    view({ tab: 'dieta', report: readerReport({ menu: { ...base.menu!, meals: [] }, diets: base.diets.map((diet) => ({ ...diet, meals: 0, onPlan: 0 })) }) })
    expect(screen.queryByRole('group', { name: 'Semana 1' })).not.toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Cena' })).toBeInTheDocument()
    await userEvent.click(nav().getByRole('button', { name: 'Evolución' }))
    expect(screen.getByRole('button', { name: /^Dieta 1,.*– según el plan/ })).toBeInTheDocument()
  })

  it('con menos de dos visitas la columna es «Medida»', () => {
    const base = readerReport()
    view({ tab: 'evolucion', report: readerReport({ measurements: base.measurements.map((item) => ({ ...item, visit: false })) }) })
    expect(screen.getByText('Medida')).toBeInTheDocument()
  })
})

describe('fotos', () => {
  const photo = (day: string, pose: 'front' | 'side') => ({ day, pose, url: `https://x.test/${day}-${pose}.jpg` })
  const ready = (days: string[], reload = vi.fn()): ReaderPhotosState => ({ status: 'ready', photos: days.flatMap((day) => [photo(day, 'front'), photo(day, 'side')]), reload })

  it('compara la primera con la última y cambia la postura', async () => {
    view({ tab: 'fotos', photos: ready(['2026-10-01', '2026-12-10']) })
    expect(heading()).toContain('Del 1 oct al 10 dic')
    expect(screen.getAllByRole('img', { name: /^Frente/ })).toHaveLength(2)
    await userEvent.click(screen.getByRole('button', { name: 'Espalda' }))
    expect(screen.getAllByText(/No hay foto de espalda/)).toHaveLength(2)
  })

  it('al fallar una imagen pide otras direcciones una sola vez', () => {
    const reload = vi.fn()
    view({ tab: 'fotos', photos: ready(['2026-10-01', '2026-12-10'], reload) })
    for (const image of screen.getAllByRole('img', { name: /^Frente/ })) fireEvent.error(image)
    expect(reload).toHaveBeenCalledTimes(1)
  })

  it('con muchas fechas usa un desplegable', async () => {
    view({ tab: 'fotos', photos: ready(['2026-10-01', '2026-10-15', '2026-10-29', '2026-11-12', '2026-11-26', '2026-12-10', '2026-12-24']) })
    await userEvent.selectOptions(screen.getByRole('combobox', { name: 'Fecha: antes' }), '2026-12-24')
    await userEvent.selectOptions(screen.getByRole('combobox', { name: 'Fecha: después' }), '2026-12-24')
    expect(heading()).toBe('Elige dos fechas distintas para comparar')
  })

  it('con una sola fecha enseña una foto', () => {
    view({ tab: 'fotos', photos: ready(['2026-10-01']) })
    expect(heading()).toBe('Solo hay fotos de un día')
    expect(screen.getAllByRole('figure')).toHaveLength(1)
  })

  it('si falla la carga deja reintentar', async () => {
    const reload = vi.fn()
    view({ tab: 'fotos', photos: { status: 'failed', photos: [], reload } })
    await userEvent.click(screen.getByRole('button', { name: 'Reintentar' }))
    expect(reload).toHaveBeenCalled()
  })
})
