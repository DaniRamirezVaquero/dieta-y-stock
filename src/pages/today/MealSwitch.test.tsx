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
  render(
    <MealSwitch
      entry={entry}
      shown={A}
      defaultOption={A}
      date="2026-11-02"
      householdId="h1"
      userId="u1"
      perPerson={false}
      batches={[]}
      onChanged={onChanged}
      {...extra}
    />,
  )
  return { user: userEvent.setup(), onChanged }
}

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
    const { user, onChanged } = setup()
    await user.click(screen.getByRole('button', { name: 'Cambiar desayuno' }))
    await user.click(screen.getByRole('button', { name: 'Tostadas' }))
    expect(mocks.savePlan).toHaveBeenCalledWith('h1', [{ date: '2026-11-02', meal: 'breakfast', optionId: 'b' }], [])
    await waitFor(() => expect(onChanged).toHaveBeenCalled())
    expect(screen.getByRole('button', { name: 'Cambiar desayuno' })).toHaveAttribute('aria-expanded', 'false')
    expect(screen.getByRole('button', { name: 'Cambiar desayuno' })).toHaveFocus()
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
    expect(screen.getByRole('button', { name: 'Cambiar desayuno' })).toHaveAttribute('aria-expanded', 'true')
    expect(onChanged).not.toHaveBeenCalled()
  })
})
