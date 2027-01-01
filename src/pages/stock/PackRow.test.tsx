import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { draftFromProposal, type DraftPack } from '@/lib/packDraft'
import type { ProposedPack } from '@/lib/packProposal'
import { PackRow } from './PackRow'

const proposed = (patch: Partial<ProposedPack> = {}, grams?: number): DraftPack => {
  const draft = draftFromProposal([
    { mealDate: '2027-01-01', meal: 'lunch', cut: null, grams: 240, wanted: 240, dishName: 'Lentejas con verduras y pollo', ...patch },
  ])[0]
  return { ...draft, grams: grams ?? draft.grams }
}

const row = (draft: DraftPack, { spare = 0, trimmed, number = 3 }: { spare?: number; trimmed?: number; number?: number | null } = {}) => {
  const onGrams = vi.fn((_grams: number) => false)
  render(
    <ul>
      <PackRow draft={draft} number={number} spare={spare} trimmed={trimmed} onGrams={onGrams} />
    </ul>,
  )
  return onGrams
}

describe('PackRow', () => {
  it('enseña el plato como texto principal y la comida con su fecha y corte debajo, truncados', () => {
    row(proposed({ cut: 'en tiras' }))
    expect(screen.getByText('Lentejas con verduras y pollo').className).toContain('truncate')
    expect(screen.getByText('Almuerzo · vie 1 · en tiras').className).toContain('truncate')
    expect(screen.getByLabelText('Peso del paquete 3, gramos')).toHaveValue('240')
  })

  it('sin nombre de plato se queda la comida con su fecha, y el corte debajo', () => {
    row(proposed({ dishName: null, cut: 'en filetes' }))
    expect(screen.getByText('Almuerzo · vie 1')).toBeInTheDocument()
    expect(screen.getByText('en filetes')).toBeInTheDocument()
  })

  it('la tercera línea solo sale si hace falta', () => {
    row(proposed())
    expect(screen.queryByText(/El plan pide|Recortado|No se guarda/)).toBeNull()
  })

  it('un paquete corto dice lo que pide el plan', () => {
    row(proposed({ grams: 90, wanted: 290 }))
    expect(screen.getByText('El plan pide 290 g')).toBeInTheDocument()
  })

  it('un paquete recortado dice lo que tenía', () => {
    row(proposed({}, 200), { trimmed: 240 })
    expect(screen.getByText('Recortado, era 240 g')).toBeInTheDocument()
  })

  it('a 0 no lleva número y dice que no se guarda', () => {
    row(proposed({}, 0), { number: null })
    expect(screen.getByText('No se guarda paquete')).toBeInTheDocument()
    expect(screen.getByLabelText('Peso del paquete: Lentejas con verduras y pollo, gramos')).toHaveValue('0')
  })

  it('el peso se aplica al salir del campo, no a cada tecla; vacío vuelve a lo que había', async () => {
    const onGrams = row(proposed(), { spare: 90 })
    const field = screen.getByLabelText('Peso del paquete 3, gramos')
    await userEvent.clear(field)
    await userEvent.type(field, '300')
    expect(onGrams).not.toHaveBeenCalled()
    await userEvent.tab()
    expect(onGrams).toHaveBeenCalledExactlyOnceWith(300)

    await userEvent.clear(field)
    await userEvent.tab()
    await userEvent.tab()
    expect(onGrams).toHaveBeenCalledTimes(1)
    await waitFor(() => expect(field).toHaveValue('240'))
  })

  it('al enfocarlo se abre la franja con la pista y los pasos de 10 g, sin quitar el foco', async () => {
    const onGrams = row(proposed(), { spare: 90 })
    const field = screen.getByLabelText('Peso del paquete 3, gramos')
    await userEvent.click(field)
    expect(screen.getByText('Hasta 330 g con el sobrante')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Añadir 10 g: Lentejas con verduras y pollo' }))
    expect(onGrams).toHaveBeenLastCalledWith(250)
    expect(field).toHaveFocus()
  })

  it('al pasar del tope lo dice y la franja sigue abierta al salir', async () => {
    const onGrams = row(proposed(), { spare: 90 })
    onGrams.mockReturnValue(true)
    const field = screen.getByLabelText('Peso del paquete 3, gramos')
    await userEvent.clear(field)
    await userEvent.type(field, '400')
    await userEvent.tab()
    field.blur()

    expect(screen.getByText('Tope: no queda más sobrante').closest('[inert]')).toBeNull()
  })
})
