import { render, screen } from '@testing-library/react'
import { useEffect } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { lazyScreen } from './lazyScreen'

const mocks = vi.hoisted(() => ({ order: [] as string[] }))
vi.mock('@/lib/dataCache', () => ({ requireFreshData: () => void mocks.order.push('frescos'), clearDataCache: () => undefined }))

function Loads() {
  useEffect(() => {
    mocks.order.push('carga')
  }, [])
  return <p>Pantalla</p>
}

describe('lazyScreen', () => {
  beforeEach(() => {
    mocks.order = []
  })

  it('exige datos frescos antes de que la pantalla cargue los suyos', async () => {
    render(lazyScreen('Loads', () => Promise.resolve({ Loads }), null))
    await screen.findByText('Pantalla')
    expect(mocks.order).toEqual(['frescos', 'carga'])
  })

  it('una pantalla que solo enseña puede empezar por lo guardado', async () => {
    render(lazyScreen('Loads', () => Promise.resolve({ Loads }), null, { cached: true }))
    await screen.findByText('Pantalla')
    expect(mocks.order).toEqual(['carga'])
  })

  it('enseña el hueco mientras llega el código y luego la pantalla', async () => {
    render(lazyScreen('Demo', () => Promise.resolve({ Demo: () => <p>Pantalla</p> }), <p>Esqueleto</p>))
    expect(screen.getByText('Esqueleto')).toBeInTheDocument()
    expect(await screen.findByText('Pantalla')).toBeInTheDocument()
  })
})
