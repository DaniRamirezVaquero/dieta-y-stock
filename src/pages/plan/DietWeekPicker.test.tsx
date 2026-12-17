import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { summary } from '@/test/dayFixtures'
import type { DietSummary } from '@/lib/diets'
import { FoldSection } from '@/components/FoldSection'
import { eligibleDiets } from '@/lib/dietWeekImpact'
import { DietWeekPicker } from './DietWeekPicker'

const MONDAY = '2026-11-09'
const two = (extra: Partial<DietSummary> = {}) => summary('a', '2026-11-02', { name: 'Dieta A', rotationWeeks: 2, ...extra })

// «Hoy» es el lunes de la semana que se mira: ni pasada ni futura.
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date(2026, 10, 9, 12))
})
afterEach(() => {
  vi.useRealTimers()
})

type PickerProps = Omit<Parameters<typeof DietWeekPicker>[0], 'open'>

// Dentro de su plegable, como en «Semana»: él pone el título y el botón de abrir.
function Harness(props: PickerProps) {
  const [open, setOpen] = useState(false)
  return (
    <FoldSection id="rotation" title="Cambiar semana de la dieta" open={open} onToggle={() => setOpen((now) => !now)}>
      <DietWeekPicker open={open} {...props} />
    </FoldSection>
  )
}

function setup(diets: DietSummary[], props: Partial<PickerProps> = {}) {
  const onChange = vi.fn()
  render(<Harness monday={MONDAY} diets={diets} busy={false} message={null} error={null} onChange={onChange} {...props} />)
  return { user: userEvent.setup(), onChange }
}
const toggle = () => screen.getByRole('button', { name: 'Cambiar semana de la dieta' })
const open = (user: ReturnType<typeof userEvent.setup>) => user.click(toggle())

describe('eligibleDiets', () => {
  it('deja solo dietas con rotación que ya han empezado, y nada en semanas pasadas', () => {
    const single = summary('b', '2026-11-02')
    const later = two({ id: 'c', startsOn: '2026-11-16' })
    expect(eligibleDiets([single, later, two()], MONDAY).map((diet) => diet.id)).toEqual(['a'])
    expect(eligibleDiets([two()], '2026-11-02')).toEqual([])
  })
})

describe('DietWeekPicker', () => {
  it('no se pinta con una dieta de una semana ni antes de que empiece', () => {
    const { container } = render(
      <DietWeekPicker
        open={false}
        monday={MONDAY}
        diets={[summary('b', '2026-11-02'), two({ id: 'c', startsOn: '2026-11-16' })]}
        busy={false}
        message={null}
        error={null}
        onChange={vi.fn()}
      />,
    )
    expect(container).toBeEmptyDOMElement()
  })

  it('no se pinta en una semana pasada, pero sí en la que está en curso', () => {
    const past = render(
      <DietWeekPicker open={false} monday="2026-11-02" diets={[two()]} busy={false} message={null} error={null} onChange={vi.fn()} />,
    )
    expect(past.container).toBeEmptyDOMElement()
    past.unmount()
    vi.setSystemTime(new Date(2026, 10, 15, 23)) // domingo de la misma semana
    setup([two()])
    expect(toggle()).toBeInTheDocument()
  })

  it('abre el selector con la semana que toca y las semanas de la rotación', async () => {
    const { user } = setup([two()])
    await open(user)
    expect(screen.getByLabelText('Semana de la dieta')).toHaveValue('2')
    expect(screen.getAllByRole('option').map((option) => option.textContent)).toEqual(['Semana 1', 'Semana 2'])
    expect(screen.getByText('Las semanas siguientes siguen el orden desde aquí.')).toBeInTheDocument()
  })

  it('el botón es un interruptor: abre, lleva el foco al selector y cierra', async () => {
    const { user } = setup([two()])
    expect(toggle()).toHaveAttribute('aria-expanded', 'false')
    const fold = () => screen.getByLabelText('Semana de la dieta').closest('[aria-hidden]')
    expect(fold()).toHaveAttribute('aria-hidden', 'true')
    await open(user)
    expect(toggle()).toHaveAttribute('aria-expanded', 'true')
    expect(fold()).toHaveAttribute('aria-hidden', 'false')
    expect(screen.getByLabelText('Semana de la dieta')).toHaveFocus()
    await user.click(toggle())
    expect(toggle()).toHaveAttribute('aria-expanded', 'false')
    expect(fold()).toHaveAttribute('aria-hidden', 'true')
  })

  it('sin cambio en este lunes no ofrece volver al orden normal', async () => {
    const { user } = setup([two({ weekShifts: [{ fromMonday: '2026-11-02', week: 1 }] })])
    await open(user)
    expect(screen.queryByRole('button', { name: 'Volver al orden normal' })).not.toBeInTheDocument()
  })

  it('con un cambio en este lunes lo ofrece, avisa con null y lleva el foco al selector', async () => {
    const diet = two({ weekShifts: [{ fromMonday: MONDAY, week: 1 }] })
    const { user, onChange } = setup([diet])
    await open(user)
    await user.click(screen.getByRole('button', { name: 'Volver al orden normal' }))
    expect(onChange).toHaveBeenCalledWith(diet, null)
    expect(screen.getByLabelText('Semana de la dieta')).toHaveFocus()
  })

  it('con un cambio activo, la pista dice desde cuándo', async () => {
    const { user } = setup([two({ weekShifts: [{ fromMonday: MONDAY, week: 1 }] })])
    await open(user)
    expect(screen.getByText('Cambiada desde el lunes 9 nov.')).toBeInTheDocument()
    expect(screen.queryByText('Las semanas siguientes siguen el orden desde aquí.')).not.toBeInTheDocument()
  })

  it('elegir otra semana avisa; elegir la que ya sale, no', async () => {
    const diet = two()
    const { user, onChange } = setup([diet])
    await open(user)
    await user.selectOptions(screen.getByLabelText('Semana de la dieta'), '2')
    expect(onChange).not.toHaveBeenCalled()
    await user.selectOptions(screen.getByLabelText('Semana de la dieta'), '1')
    expect(onChange).toHaveBeenCalledWith(diet, 1)
  })

  it('elegir la semana que tocaría sin el cambio lo quita en vez de guardar uno inútil', async () => {
    // Sin cambios, esta semana sería la 2; el cambio la deja en la 1.
    const diet = two({ weekShifts: [{ fromMonday: MONDAY, week: 1 }] })
    const { user, onChange } = setup([diet])
    await open(user)
    await user.selectOptions(screen.getByLabelText('Semana de la dieta'), '2')
    expect(onChange).toHaveBeenCalledWith(diet, null)
  })

  it('con dos dietas, un selector por cada una con su nombre', async () => {
    const { user } = setup([two(), two({ id: 'b', name: 'Dieta B', startsOn: MONDAY })])
    await open(user)
    expect(screen.getByLabelText('Semana de «Dieta A»')).toHaveValue('2')
    expect(screen.getByLabelText('Semana de «Dieta B»')).toHaveValue('1')
  })

  it('mientras guarda el selector sigue enfocable (aria-disabled), ignora el cambio y el botón se deshabilita', async () => {
    const { user, onChange } = setup([two({ weekShifts: [{ fromMonday: MONDAY, week: 1 }] })], { busy: true })
    await open(user)
    const select = screen.getByLabelText('Semana de la dieta')
    expect(select).toHaveAttribute('aria-disabled', 'true')
    expect(select).not.toBeDisabled()
    await user.selectOptions(select, '2')
    expect(onChange).not.toHaveBeenCalled()
    expect(screen.getByRole('button', { name: 'Volver al orden normal' })).toBeDisabled()
  })

  it('avisa antes de guardar si la semana tiene elecciones o tandas, solo de la dieta afectada', async () => {
    const { user } = setup([two(), two({ id: 'b', name: 'Dieta B', startsOn: MONDAY })], { dietsWithRecords: ['a'] })
    await open(user)
    const warning = screen.getByText(/Las elecciones y tandas de esta semana son de la semana 2/)
    expect(warning).toHaveTextContent('dejarán de verse')
    expect(warning).toHaveTextContent('«Volver al orden normal» las recupera.')
    expect(screen.getAllByText(/Las elecciones y tandas/)).toHaveLength(1)
  })

  it('sin elecciones ni tandas no avisa de nada', async () => {
    const { user } = setup([two()])
    await open(user)
    expect(screen.queryByText(/dejarán de verse/)).not.toBeInTheDocument()
  })

  it('el estado y el error están siempre montados, ocultos si están vacíos', async () => {
    const { user } = setup([two()])
    await open(user)
    const status = screen.getByRole('status')
    const alert = screen.getByRole('alert')
    expect(status).toBeEmptyDOMElement()
    expect(alert).toBeEmptyDOMElement()
  })

  it('pinta el mensaje en status y el error en alert', async () => {
    const { user } = setup([two()], { message: 'Hecho.', error: 'Falló.' })
    await open(user)
    expect(screen.getByRole('status')).toHaveTextContent('Hecho.')
    expect(screen.getByRole('alert')).toHaveTextContent('Falló.')
  })

  it('al volver a la pantalla el selector vuelve cerrado: los pliegues no se recuerdan', async () => {
    const { user } = setup([two()])
    await open(user)
    expect(toggle()).toHaveAttribute('aria-expanded', 'true')
    cleanup()
    setup([two()])
    expect(toggle()).not.toHaveAttribute('aria-expanded', 'true')
  })

  it('al volver con el selector abierto no le roba el foco a quien llega', async () => {
    const { user } = setup([two()])
    await open(user)
    cleanup()
    setup([two()])
    expect(document.body).toHaveFocus()
  })
})
