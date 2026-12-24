import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { lazyScreen } from './lazyScreen'

describe('lazyScreen', () => {
  it('enseña el hueco mientras llega el código y luego la pantalla', async () => {
    render(lazyScreen('Demo', () => Promise.resolve({ Demo: () => <p>Pantalla</p> }), <p>Esqueleto</p>))
    expect(screen.getByText('Esqueleto')).toBeInTheDocument()
    expect(await screen.findByText('Pantalla')).toBeInTheDocument()
  })
})
