import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import type { CopySource } from '@/lib/dietRepeats'
import { CopyDayPanel, type CopyDayPanelProps } from './CopyDayPanel'

const SOURCES: CopySource[] = [
  { week: 1, weekday: 6, meals: ['lunch', 'dinner'] },
  { week: 1, weekday: 1, meals: ['dinner'] },
]

function setup(over: Partial<CopyDayPanelProps> = {}) {
  const props = {
    target: { week: 2 as const, weekday: 6 as const, meals: ['lunch' as const, 'dinner' as const] },
    sources: SOURCES,
    showWeek: true,
    describeMeal: (source: CopySource, meal: string) => `${meal} del ${source.week}-${source.weekday}`,
    busy: false,
    error: null,
    onCopy: vi.fn(),
    onCancel: vi.fn(),
    ...over,
  }
  render(<CopyDayPanel {...props} />)
  return props
}
const copyButton = () => screen.getByRole('button', { name: 'Copiar' })

describe('CopyDayPanel', () => {
  it('propone el primer origen con sus comidas marcadas y se lleva el foco', async () => {
    const props = setup()
    const select = screen.getByRole('combobox', { name: 'Copiar de' })
    expect(select).toHaveFocus()
    expect(screen.getByRole('option', { name: 'Sábado · semana 1' })).toHaveProperty('selected', true)
    await userEvent.click(copyButton())
    expect(props.onCopy).toHaveBeenCalledWith(SOURCES[0], ['lunch', 'dinner'])
  })

  it('enseña lo que se va a copiar de cada comida, según el origen', async () => {
    setup()
    expect(screen.getByRole('checkbox', { name: /^Cena/ })).toHaveAccessibleName('Cena dinner del 1-6')
    await userEvent.selectOptions(screen.getByRole('combobox'), '1-1')
    expect(screen.getByText('dinner del 1-1')).toBeInTheDocument()
  })

  it('al cambiar de origen solo ofrece lo que ese día tiene, otra vez marcado', async () => {
    const props = setup()
    await userEvent.click(screen.getByRole('checkbox', { name: /^Cena/ }))
    await userEvent.selectOptions(screen.getByRole('combobox'), '1-1')
    expect(screen.queryByRole('checkbox', { name: /^Almuerzo/ })).not.toBeInTheDocument()
    await userEvent.click(copyButton())
    expect(props.onCopy).toHaveBeenCalledWith(SOURCES[1], ['dinner'])
  })

  it('copia solo lo marcado y no deja copiar sin nada', async () => {
    const props = setup()
    await userEvent.click(screen.getByRole('checkbox', { name: /^Almuerzo/ }))
    await userEvent.click(copyButton())
    expect(props.onCopy).toHaveBeenCalledWith(SOURCES[0], ['dinner'])
    await userEvent.click(screen.getByRole('checkbox', { name: /^Cena/ }))
    expect(copyButton()).toBeDisabled()
  })

  it('con una sola semana no la nombra', () => {
    setup({ showWeek: false })
    expect(screen.getByRole('option', { name: 'Sábado' })).toBeInTheDocument()
    expect(screen.getByRole('group', { name: 'Copiar al sábado' })).toBeInTheDocument()
  })

  it('se cierra con Escape o con «Cancelar»', async () => {
    const props = setup()
    await userEvent.keyboard('{Escape}')
    await userEvent.click(screen.getByRole('button', { name: 'Cancelar' }))
    expect(props.onCancel).toHaveBeenCalledTimes(2)
  })

  it('mientras copia no se puede repetir ni cancelar, y enseña el fallo', async () => {
    const props = setup({ busy: true, error: 'No se ha podido copiar.' })
    const copying = screen.getByRole('button', { name: 'Copiando…' })
    // Sin `disabled`: así no pierde el foco de quien lo ha pulsado.
    expect(copying).toHaveAttribute('aria-disabled', 'true')
    expect(copying).toBeEnabled()
    await userEvent.click(copying)
    expect(props.onCopy).not.toHaveBeenCalled()
    await userEvent.keyboard('{Escape}')
    expect(props.onCancel).not.toHaveBeenCalled()
    expect(screen.getByRole('alert')).toHaveTextContent('No se ha podido copiar.')
  })

  it('sin ningún día del que copiar solo deja cancelar', () => {
    setup({ sources: [] })
    expect(screen.getByText('Esta dieta no tiene otro día con esas comidas.')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Copiar' })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Cancelar' })).toHaveFocus()
  })
})
