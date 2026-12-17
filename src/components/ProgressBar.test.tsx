import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { ProgressBar } from './ProgressBar'

describe('ProgressBar', () => {
  it('3 de 7 → valores ARIA y 43 %', () => {
    render(<ProgressBar label="Importando" done={3} total={7} />)
    const bar = screen.getByRole('progressbar', { name: 'Importando' })
    expect(bar).toHaveAttribute('aria-valuenow', '3')
    expect(bar).toHaveAttribute('aria-valuemax', '7')
    expect((bar.firstChild as HTMLElement).style.width).toBe('43%')
  })

  it('anuncia «3 de 7 partes» y el carril se ve en claro (bg-border)', () => {
    render(<ProgressBar label="Importando" done={3} total={7} />)
    const bar = screen.getByRole('progressbar')
    expect(bar).toHaveAttribute('aria-valuetext', '3 de 7 partes')
    expect(bar.className).toContain('bg-border')
  })

  it('sin cifras es indeterminada', () => {
    render(<ProgressBar label="Leyendo" />)
    const bar = screen.getByRole('progressbar')
    expect(bar).not.toHaveAttribute('aria-valuenow')
    expect(bar).not.toHaveAttribute('aria-valuetext')
    expect((bar.firstChild as HTMLElement).style.width).toBe('30%')
  })

  it('no pasa del 100 %', () => {
    render(<ProgressBar label="x" done={9} total={7} />)
    expect((screen.getByRole('progressbar').firstChild as HTMLElement).style.width).toBe('100%')
  })
})
