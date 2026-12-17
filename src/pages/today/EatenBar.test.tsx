import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { EatenBar } from './EatenBar'

type Props = Parameters<typeof EatenBar>[0]

const draw = (props: Partial<Props> = {}) => {
  const { container, unmount } = render(<EatenBar person={1} eaten={1000} planned={1500} target={2000} {...props} />)
  const part = (name: 'plan' | 'eaten' | 'zone') => container.querySelector<HTMLElement>(`[data-bar="${name}"]`)
  return Object.assign(part, { unmount })
}
const percent = (value: string | undefined) => parseFloat(value ?? '')

describe('EatenBar', () => {
  it('el plan es un tramo rayado del color de la persona, por debajo de lo comido', () => {
    const part = draw({ person: 2 })

    expect(part('plan')).toHaveClass('bar-plan')
    expect(part('plan')?.style.getPropertyValue('--bar-color')).toBe('var(--person-2)')
    expect(part('eaten')).toHaveClass('bg-person-2')
    expect(part('plan')?.compareDocumentPosition(part('eaten') as Node)).toBe(Node.DOCUMENT_POSITION_FOLLOWING)
  })

  it('la escala es fija: la barra llega al 125 % del objetivo, sea cual sea lo comido o el plan', () => {
    const part = draw()

    expect(part('eaten')?.style.width).toBe('40%')
    expect(part('plan')?.style.width).toBe('60%')
  })

  it('lo que pasa del 125 % se queda en el final', () => {
    const part = draw({ eaten: 3000, planned: 4000 })

    expect(part('eaten')?.style.width).toBe('100%')
    expect(part('plan')?.style.width).toBe('100%')
  })

  it('la zona va del 95 % al 105 % del objetivo y cae siempre en el mismo sitio', () => {
    for (const [target, planned] of [
      [2000, 1500],
      [66, 90],
    ]) {
      const part = draw({ target, planned })
      expect(percent(part('zone')?.style.left)).toBeCloseTo(76, 3)
      expect(percent(part('zone')?.style.width)).toBeCloseTo(8, 3)
      part.unmount()
    }
  })

  it('la zona de proteína empieza un 8 % por debajo del objetivo y acaba donde las demás', () => {
    const zone = draw({ eaten: 82, planned: 136, target: 160, isProtein: true })('zone')

    expect(percent(zone?.style.left)).toBeCloseTo(73.6, 3)
    expect(percent(zone?.style.width)).toBeCloseTo(10.4, 3)
  })

  it('un plan de 148 g sobre 155 entra en la zona con holgura, no pegado al filo', () => {
    const part = draw({ planned: 148, target: 155, isProtein: true })

    expect(percent(part('plan')?.style.width) - percent(part('zone')?.style.left)).toBeGreaterThan(2)
    expect(screen.getByText(/Plan: dentro del objetivo/)).toBeInTheDocument()
  })

  it('no hay rayas ni marcas: solo la zona, el plan y lo comido', () => {
    draw({ isProtein: true })

    expect(document.querySelectorAll('[data-bar]')).toHaveLength(3)
  })

  it('la zona oscurece la barra por encima de los tramos', () => {
    const part = draw()

    expect(part('zone')).toHaveClass('inset-y-0', 'bg-foreground/25')
    expect(part('eaten')?.compareDocumentPosition(part('zone') as Node)).toBe(Node.DOCUMENT_POSITION_FOLLOWING)
  })

  it('sin plan no hay tramo rayado y sin objetivo no hay zona', () => {
    expect(draw({ planned: 0 })('plan')).toBeNull()
    expect(draw({ target: 0 })('zone')).toBeNull()
  })

  it.each([
    [1250, 1500, 'Comido: por debajo del margen. Plan: por debajo del margen.'],
    [1250, 2236, 'Comido: por debajo del margen. Plan: dentro del objetivo.'],
    [2100, 2443, 'Comido: dentro del objetivo. Plan: por encima del margen.'],
    [2443, 0, 'Comido: por encima del margen.'],
  ])('dice dónde quedan lo comido (%i) y el plan (%i)', (eaten, planned, text) => {
    draw({ eaten, planned, target: 2124 })

    expect(screen.getByText(text)).toHaveClass('sr-only')
  })

  it.each([
    [82, 155, 'Comido: por debajo del margen. Plan: dentro del objetivo.'],
    [141, 148, 'Comido: por debajo del margen. Plan: dentro del objetivo.'],
    [200, 100, 'Comido: dentro del objetivo. Plan: por debajo del margen.'],
  ])('en la proteína, pasarse cuenta como dentro (%i y %i)', (eaten, planned, text) => {
    draw({ eaten, planned, target: 155, isProtein: true })

    expect(screen.getByText(text)).toHaveClass('sr-only')
  })
})
