import type { ComponentProps } from 'react'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { MenuEntry } from '@/lib/dayMenu'
import { option, slot } from '@/lib/planTestKit'
import { summary } from '@/test/dayFixtures'
import { MealSwitch } from './MealSwitch'

const mocks = vi.hoisted(() => ({ savePlan: vi.fn(), setPersonChoices: vi.fn() }))
vi.mock('@/lib/supabase', () => ({ supabase: {} }))
vi.mock('@/lib/plan', () => ({ savePlan: mocks.savePlan, setPersonChoices: mocks.setPersonChoices }))

const A = option('a', 'Avena')
const B = option('b', 'Tostadas')
const entry: MenuEntry = { meal: 'breakfast', diet: summary('d', '2026-11-02'), slot: slot('s-bk', 'breakfast', null, null, [A, B]), option: A, isFree: false }

const setup = (extra: Partial<ComponentProps<typeof MealSwitch>> = {}) => {
  const onChanged = vi.fn()
  const element = (shown: ComponentProps<typeof MealSwitch>['shown']) => (
    <MealSwitch
      entry={entry}
      defaultOption={A}
      date="2026-11-02"
      householdId="h1"
      userId="u1"
      perPerson={false}
      batches={[]}
      onChanged={onChanged}
      {...extra}
      shown={shown}
    />
  )
  const { rerender } = render(element(extra.shown ?? A))
  // Llega el día recargado con esa opción.
  const reloaded = (shown: ComponentProps<typeof MealSwitch>['shown']) => rerender(element(shown))
  return { user: userEvent.setup(), onChanged, reloaded }
}
const button = () => screen.getByRole('button', { name: 'Cambiar desayuno' })
const option_ = (name: string) => screen.getByRole('button', { name })

beforeEach(() => {
  mocks.savePlan.mockReset().mockResolvedValue({ data: null, error: null })
  mocks.setPersonChoices.mockReset().mockResolvedValue({ data: null, error: null })
})

describe('MealSwitch', () => {
  it('se despliega y se pliega con aria-expanded', async () => {
    const { user } = setup()
    const button = screen.getByRole('button', { name: 'Cambiar desayuno' })
    expect(button).toHaveAttribute('aria-expanded', 'false')
    await user.click(button)
    expect(button).toHaveAttribute('aria-expanded', 'true')
    expect(screen.getByRole('button', { name: 'Avena' })).toHaveAttribute('aria-pressed', 'true')
  })
  it('en «Casa» guarda la elegida para la casa y recarga', async () => {
    const { user, onChanged, reloaded } = setup()
    await user.click(button())
    await user.click(option_('Tostadas'))
    expect(mocks.savePlan).toHaveBeenCalledWith('h1', [{ date: '2026-11-02', meal: 'breakfast', optionId: 'b' }], [])
    await waitFor(() => expect(onChanged).toHaveBeenCalled())
    // Hasta que llega el día, la lista sigue abierta con lo elegido marcado.
    expect(button()).toHaveAttribute('aria-expanded', 'true')
    expect(option_('Tostadas')).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('group', { name: 'Desayuno de hoy' })).toHaveAttribute('aria-busy', 'true')
    reloaded(B)
    await waitFor(() => expect(button()).toHaveAttribute('aria-expanded', 'false'))
    expect(button()).toHaveFocus()
  })
  it('lo elegido se marca sin esperar al servidor y el último toque es el que queda', async () => {
    let first: (value: unknown) => void = () => {}
    mocks.savePlan.mockImplementationOnce(() => new Promise((resolve) => (first = resolve)))
    const { user, onChanged, reloaded } = setup()
    await user.click(button())
    await user.click(option_('Tostadas'))
    expect(option_('Tostadas')).toHaveAttribute('aria-pressed', 'true')
    expect(option_('Avena')).toHaveAttribute('aria-pressed', 'false')
    await user.click(option_('Avena'))
    expect(option_('Avena')).toHaveAttribute('aria-pressed', 'true')
    first({ data: null, error: null })
    await waitFor(() => expect(mocks.savePlan).toHaveBeenCalledTimes(2))
    expect(mocks.savePlan).toHaveBeenLastCalledWith('h1', [{ date: '2026-11-02', meal: 'breakfast', optionId: null }], [])
    await waitFor(() => expect(onChanged).toHaveBeenCalledTimes(1))
    reloaded(A)
    await waitFor(() => expect(button()).toHaveAttribute('aria-expanded', 'false'))
  })
  it('elegir la del turno guarda null', async () => {
    const { user } = setup({ shown: B })
    await user.click(screen.getByRole('button', { name: 'Cambiar desayuno' }))
    await user.click(screen.getByRole('button', { name: 'Avena' }))
    expect(mocks.savePlan).toHaveBeenCalledWith('h1', [{ date: '2026-11-02', meal: 'breakfast', optionId: null }], [])
  })
  it('tocar la que ya está pliega sin guardar', async () => {
    const { user } = setup()
    await user.click(screen.getByRole('button', { name: 'Cambiar desayuno' }))
    await user.click(screen.getByRole('button', { name: 'Avena' }))
    expect(mocks.savePlan).not.toHaveBeenCalled()
  })
  it('en «Mi día» cambia solo lo de quien mira y lo dice', async () => {
    const { user } = setup({ perPerson: true })
    await user.click(screen.getByRole('button', { name: 'Cambiar desayuno' }))
    expect(screen.getByText('Solo para ti. Para los dos, cámbialo en «Casa».')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Tostadas' }))
    expect(mocks.setPersonChoices).toHaveBeenCalledWith('h1', [
      { date: '2026-11-02', meal: 'breakfast', userId: 'u1', optionId: 'b' },
    ])
    expect(mocks.savePlan).not.toHaveBeenCalled()
  })
  it('si falla enseña el error y deja la lista abierta', async () => {
    mocks.savePlan.mockResolvedValue({ data: null, error: { message: 'No se ha podido guardar.' } })
    const { user, onChanged } = setup()
    await user.click(screen.getByRole('button', { name: 'Cambiar desayuno' }))
    await user.click(screen.getByRole('button', { name: 'Tostadas' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('No se ha podido guardar.')
    expect(option_('Avena')).toHaveAttribute('aria-pressed', 'true')
    expect(option_('Tostadas')).toHaveAttribute('aria-pressed', 'false')
    expect(screen.getByRole('button', { name: 'Cambiar desayuno' })).toHaveAttribute('aria-expanded', 'true')
    expect(onChanged).not.toHaveBeenCalled()
  })
})
