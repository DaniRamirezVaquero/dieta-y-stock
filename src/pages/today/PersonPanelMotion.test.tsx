import { act, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { EMPTY_DRAFT } from '@/lib/mealEstimateDraft'
import { PersonPanel, type PersonState } from './PersonPanel'
import type { DayPerson } from './useDayPortions'

const item = { member: { userId: 'u1', displayName: 'Ana' }, person: 1 } as DayPerson
const animate = vi.fn()

function Card() {
  const [state, setState] = useState<PersonState>({ choice: 'eaten', size: 'normal', estimate: EMPTY_DRAFT })
  return (
    <PersonPanel item={item} state={state} kcal={620} first={false} onChange={setState} away={<p>Campos de fuera</p>} other={<p>Campos de otra cosa</p>}>
      <p>Lo que comió</p>
    </PersonPanel>
  )
}

// Cada contenido mide distinto.
const layout = (reduce: boolean) => {
  vi.stubGlobal('matchMedia', () => ({ matches: reduce }))
  Object.defineProperty(HTMLElement.prototype, 'offsetHeight', {
    configurable: true,
    get(this: HTMLElement) {
      return this.firstElementChild?.textContent?.length ?? 0
    },
  })
  Object.defineProperty(HTMLElement.prototype, 'animate', { configurable: true, value: animate })
}

const press = (name: string) => userEvent.click(screen.getByRole('button', { name }))

afterEach(() => {
  vi.unstubAllGlobals()
  Reflect.deleteProperty(HTMLElement.prototype, 'offsetHeight')
  Reflect.deleteProperty(HTMLElement.prototype, 'animate')
  animate.mockReset()
})

describe('PersonPanel: cambiar cómo comió (issue 462)', () => {
  it('la primera vez no se anima; al cambiar, la altura pasa de una a otra y lo viejo queda apartado', async () => {
    layout(false)
    render(<Card />)
    expect(animate).not.toHaveBeenCalled()
    await press('Fuera')
    expect(animate).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ duration: 300 }))
    expect(screen.getByText('Lo que comió').closest('[inert]')).not.toBeNull()
    expect(screen.getByText('Campos de fuera').closest('[inert]')).toBeNull()
  })

  it('tocando varias seguidas solo queda a la vista la última, y «Se la saltó» deja el hueco vacío', async () => {
    layout(false)
    render(<Card />)
    await press('Otra cosa')
    await press('Fuera')
    await press('Se la saltó')
    for (const text of screen.queryAllByText(/Lo que comió|Campos de/)) expect(text.closest('[inert]')).not.toBeNull()
    await act(() => new Promise((resolve) => setTimeout(resolve, 150)))
    expect(screen.queryByText(/Lo que comió|Campos de/)).toBeNull()
  })

  it('con «reducir movimiento» no anima la altura', async () => {
    layout(true)
    render(<Card />)
    await press('Fuera')
    expect(animate).not.toHaveBeenCalled()
  })
})
