import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { draftFromDiet, mainSlots, type DraftError } from '@/lib/dietChoices'
import { diet, option, slot } from '@/lib/planTestKit'
import { MainMealChoices } from './MainMealChoices'

vi.mock('@/lib/supabase', () => ({ supabase: {} }))

const lunch = (id: string, week: 1 | 2) =>
  slot(id, 'lunch', week, 1, [option(`${id}-a`, `Lentejas ${id}`), option(`${id}-b`, `Salmón ${id}`)])
const DIET = diet('d1', '2026-11-02', [lunch('w1', 1), lunch('w2', 2)], { rotationWeeks: 2 })

const view = (error: DraftError | null) => (
  <MainMealChoices
    dietId="d1"
    slots={mainSlots(DIET)}
    rotationWeeks={2}
    draft={draftFromDiet(DIET)}
    error={error}
    onPick={() => {}}
    onToggle={() => {}}
  />
)
const second = () => screen.getByRole('button', { name: 'Semana 2' })

describe('MainMealChoices', () => {
  it('un error en una semana plegada la abre y lo dice en su comida', () => {
    const { rerender } = render(view(null))
    expect(second()).toHaveAttribute('aria-expanded', 'false')

    rerender(view({ key: 'w2', message: 'Marca al menos una opción.' }))

    expect(second()).toHaveAttribute('aria-expanded', 'true')
    expect(screen.getByRole('alert')).toHaveTextContent('Marca al menos una opción.')
  })

  it('sigue abierta al quitarse el error y se puede cerrar', async () => {
    const { rerender } = render(view(null))
    rerender(view({ key: 'w2', message: 'Marca al menos una opción.' }))
    rerender(view(null))
    expect(second()).toHaveAttribute('aria-expanded', 'true')

    await userEvent.click(second())

    expect(second()).toHaveAttribute('aria-expanded', 'false')
  })

  it('las semanas abiertas se recuerdan al salir y volver, por dieta', async () => {
    const first = render(view(null))
    await userEvent.click(second())
    expect(second()).toHaveAttribute('aria-expanded', 'true')
    first.unmount()

    render(view(null))
    expect(second()).toHaveAttribute('aria-expanded', 'true')
  })

  it('lo guardado de otra forma o inválido se ignora', () => {
    sessionStorage.setItem('app:diets:choices:d1:open', '"semana 2"')
    render(view(null))
    expect(second()).toHaveAttribute('aria-expanded', 'false')
  })
})
