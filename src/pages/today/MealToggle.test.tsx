import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { ComponentProps } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { MealToggle } from './MealToggle'

const setup = (props: Partial<ComponentProps<typeof MealToggle>> = {}) => {
  const onToggle = vi.fn()
  const view = render(
    <MealToggle expanded={false} label="Comida · 14:00" isNow={false} title="Lentejas" controls="body" onToggle={onToggle} {...props} />,
  )
  return { ...view, onToggle }
}

describe('MealToggle', () => {
  it('el título es un encabezado, igual plegada y abierta', () => {
    const { rerender } = setup()
    const before = screen.getByRole('heading', { name: 'Lentejas' }).className
    rerender(<MealToggle expanded label="Comida · 14:00" isNow={false} title="Lentejas" controls="body" onToggle={vi.fn()} />)
    expect(screen.getByRole('heading', { name: 'Lentejas' }).className).toBe(before)
    expect(screen.getByRole('button', { name: 'Plegar Comida · 14:00' })).toHaveAccessibleDescription('Lentejas')
  })

  it('el botón cubre la cabecera y dice hora, plato y lo que faltó', async () => {
    const { onToggle } = setup({ missingBadge: 'Faltó nueces' })
    const button = screen.getByRole('button')
    expect(button).toHaveAccessibleName('Comida · 14:00 Lentejas Faltó nueces')
    await userEvent.click(button)
    expect(onToggle).toHaveBeenCalledOnce()
  })

  it('el título largo se recorta a dos líneas solo plegada (#469)', () => {
    const title = 'Un cruasán a la plancha y un café con leche. '.repeat(11)
    const props = { expanded: false, label: 'Almuerzo · 14:30', isNow: false, title, clampTitle: true, controls: 'body', onToggle: vi.fn() }
    const { rerender } = render(<MealToggle {...props} />)
    expect(screen.getByRole('heading').querySelector('.line-clamp-2')).toHaveTextContent(title.trim())
    rerender(<MealToggle {...props} expanded />)
    expect(screen.getByRole('heading').querySelector('.line-clamp-2')).toBeNull()
    expect(screen.getByRole('heading')).toHaveTextContent(title.trim())
  })

  it('tacha el plato que nadie comió', () => {
    setup({ struck: true })
    expect(screen.getByRole('heading')).toHaveClass('line-through')
  })

  it('con platos distintos se queda en la hora', () => {
    setup({ title: null, isNow: true })
    expect(screen.queryByRole('heading')).not.toBeInTheDocument()
    expect(screen.getByRole('button')).toHaveAccessibleName('Comida · 14:00 · Ahora')
  })

  // Abierta, el chevron gira y eso lo pinta por encima del botón: no puede quedarse con el toque.
  it('el chevron no intercepta el toque, ni plegada ni abierta', () => {
    const { container } = setup({ expanded: true })
    expect(container.querySelector('.lucide-chevron-down')).toHaveClass('pointer-events-none')
  })

  it('el «⋯» va antes del chevron', () => {
    const { container } = setup({ menu: <button type="button">Más</button> })
    const menu = screen.getByRole('button', { name: 'Más' })
    expect(menu.compareDocumentPosition(container.querySelector('.lucide-chevron-down')!)).toBe(Node.DOCUMENT_POSITION_FOLLOWING)
  })
})
