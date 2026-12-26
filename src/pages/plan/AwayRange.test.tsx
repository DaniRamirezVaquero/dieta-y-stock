import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { FoldSection } from '@/components/FoldSection'
import { AwayRange } from './AwayRange'

const mocks = vi.hoisted(() => ({ setAwayRange: vi.fn() }))
vi.mock('@/lib/supabase', () => ({ supabase: {} }))
vi.mock('@/lib/plan', () => ({ setAwayRange: mocks.setAwayRange }))

const PEOPLE = [
  { userId: 'u1', name: 'Dani', person: 1 as const },
  { userId: 'u2', name: 'Ana', person: 2 as const },
]

// Dentro de su plegable, como en «Semana»: él pone el título y el botón de abrir.
function Harness({ people, onMarked }: { people: typeof PEOPLE; onMarked: () => void }) {
  const [open, setOpen] = useState(false)
  return (
    <FoldSection id="away" title="Fuera varios días" open={open} onToggle={() => setOpen((now) => !now)}>
      <AwayRange open={open} householdId="h1" people={people} onMarked={onMarked} />
    </FoldSection>
  )
}

function setup(people = PEOPLE) {
  const onMarked = vi.fn()
  render(<Harness people={people} onMarked={onMarked} />)
  return { user: userEvent.setup({ advanceTimers: () => undefined }), onMarked }
}
const open = (user: ReturnType<typeof userEvent.setup>) => user.click(screen.getByRole('button', { name: 'Fuera varios días' }))
const setField = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } })
const setTo = (_user: ReturnType<typeof userEvent.setup>, value: string) => setField('Hasta', value)

beforeEach(() => {
  mocks.setAwayRange.mockReset()
  mocks.setAwayRange.mockResolvedValue({ data: [], error: null })
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date(2026, 10, 24, 12))
})
afterEach(() => vi.useRealTimers())

describe('AwayRange', () => {
  it('la tarjeta empieza plegada y el interruptor la abre y la cierra', async () => {
    const { user } = setup()
    const toggle = screen.getByRole('button', { name: 'Fuera varios días' })
    expect(toggle).toHaveAttribute('aria-expanded', 'false')

    await open(user)
    expect(toggle).toHaveAttribute('aria-expanded', 'true')
    expect(screen.getByLabelText('Desde')).toHaveValue('2026-11-24')
    expect(screen.getByText('Esos días no se planifican ni se compran.')).toBeVisible()
    await open(user)
    expect(toggle).toHaveAttribute('aria-expanded', 'false')
  })

  it('marca fuera a las dos personas y entrega lo marcado, con solo las filas nuevas', async () => {
    const added = [{ date: '2026-11-24', meal: 'lunch', userId: 'u1' }]
    mocks.setAwayRange.mockResolvedValue({ data: added, error: null })
    const { user, onMarked } = setup()
    await open(user)
    await setTo(user, '2026-11-26')
    await user.click(screen.getByRole('button', { name: 'Marcar fuera' }))

    expect(mocks.setAwayRange).toHaveBeenCalledWith('h1', ['2026-11-24', '2026-11-25', '2026-11-26'], ['u1', 'u2'])
    expect(onMarked).toHaveBeenCalledWith({ from: '2026-11-24', to: '2026-11-26', names: ['Dani', 'Ana'], added })
  })

  it('solo marca a quien queda elegido', async () => {
    const { user } = setup()
    await open(user)
    await user.click(screen.getByRole('checkbox', { name: 'Dani' }))
    await user.click(screen.getByRole('button', { name: 'Marcar fuera' }))

    expect(mocks.setAwayRange).toHaveBeenCalledWith('h1', ['2026-11-24'], ['u2'])
  })

  it('ya no hay «Quitar ausencias»', async () => {
    const { user } = setup()
    await open(user)
    expect(screen.queryByRole('button', { name: 'Quitar ausencias' })).not.toBeInTheDocument()
  })

  it('«Hasta» empieza igual que «Desde» y lo sigue mientras nadie lo toque', async () => {
    const { user } = setup()
    await open(user)
    expect(screen.getByLabelText('Hasta')).toHaveValue('2026-11-24')

    setField('Desde', '2026-11-26')
    expect(screen.getByLabelText('Hasta')).toHaveValue('2026-11-26')

    setField('Hasta', '2026-11-28')
    setField('Desde', '2026-11-27')
    expect(screen.getByLabelText('Hasta')).toHaveValue('2026-11-28')
  })

  it('un día solo (Hasta sin tocar) se marca sin más', async () => {
    const { user } = setup()
    await open(user)
    await user.click(screen.getByRole('button', { name: 'Marcar fuera' }))

    expect(mocks.setAwayRange).toHaveBeenCalledWith('h1', ['2026-11-24'], ['u1', 'u2'])
  })

  it('con una fecha vacía lo dice por causa y lleva el foco a «Desde»', async () => {
    const { user, onMarked } = setup()
    await open(user)
    setField('Desde', '')
    await user.click(screen.getByRole('button', { name: 'Marcar fuera' }))

    expect(screen.getByRole('alert')).toHaveTextContent('Elige las dos fechas.')
    expect(screen.getByLabelText('Desde')).toHaveFocus()
    expect(mocks.setAwayRange).not.toHaveBeenCalled()
    expect(onMarked).not.toHaveBeenCalled()
  })

  it('un rango de más de 31 días lo dice y lleva el foco a «Hasta»', async () => {
    const { user } = setup()
    await open(user)
    await setTo(user, '2026-12-31') // 38 días
    await user.click(screen.getByRole('button', { name: 'Marcar fuera' }))

    expect(screen.getByRole('alert')).toHaveTextContent('Como mucho 31 días.')
    expect(screen.getByLabelText('Hasta')).toHaveFocus()
    expect(mocks.setAwayRange).not.toHaveBeenCalled()
  })

  it('«Hasta» antes de «Desde» lo dice', async () => {
    const { user } = setup()
    await open(user)
    await setTo(user, '2026-11-20')
    await user.click(screen.getByRole('button', { name: 'Marcar fuera' }))

    expect(screen.getByRole('alert')).toHaveTextContent('«Desde» va después de «Hasta».')
  })

  it('al abrir el panel lo acerca a la vista', async () => {
    const scroll = vi.fn()
    Element.prototype.scrollIntoView = scroll
    const { user } = setup()
    await open(user)

    expect(scroll).toHaveBeenCalledWith({ block: 'nearest' })
  })

  it('con 0 personas elegidas no guarda', async () => {
    const { user } = setup()
    await open(user)
    await setTo(user, '2026-11-25')
    await user.click(screen.getByRole('checkbox', { name: 'Dani' }))
    await user.click(screen.getByRole('checkbox', { name: 'Ana' }))
    await user.click(screen.getByRole('button', { name: 'Marcar fuera' }))

    expect(screen.getByRole('alert')).toHaveTextContent('Elige al menos a una persona.')
    expect(mocks.setAwayRange).not.toHaveBeenCalled()
  })

  it('si falla el guardado, enseña el error y no recarga', async () => {
    mocks.setAwayRange.mockResolvedValue({ data: null, error: { message: 'No se ha podido guardar.' } })
    const { user, onMarked } = setup()
    await open(user)
    await setTo(user, '2026-11-25')
    await user.click(screen.getByRole('button', { name: 'Marcar fuera' }))

    expect(screen.getByRole('alert')).toHaveTextContent('No se ha podido guardar.')
    expect(onMarked).not.toHaveBeenCalled()
  })

  it('con una sola persona en la casa no pregunta quién', async () => {
    const { user } = setup([PEOPLE[0]])
    await open(user)
    expect(screen.queryByText('Quién')).not.toBeInTheDocument()
  })

  it('al volver a la pantalla la tarjeta vuelve cerrada: los pliegues no se recuerdan', async () => {
    const { user } = setup()
    await open(user)
    cleanup()
    setup()
    expect(screen.getByRole('button', { name: 'Fuera varios días' })).not.toHaveAttribute('aria-expanded', 'true')
  })

  it('al volver con la tarjeta abierta no le roba el foco a quien llega', async () => {
    const { user } = setup()
    await open(user)
    cleanup()
    setup()
    expect(document.body).toHaveFocus()
  })
})
