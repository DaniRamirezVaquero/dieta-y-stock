import { act, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { SimilarFoodsNotice } from './SimilarFoodsNotice'

const foods = [
  { id: 'a', name: 'Huevos' },
  { id: 'b', name: 'Pechuga de pavo en lonchas' },
  { id: 'c', name: 'Pavo' },
]

const setup = (props: Partial<React.ComponentProps<typeof SimilarFoodsNotice>> = {}) =>
  render(
    <MemoryRouter>
      <SimilarFoodsNotice name="" foods={foods} {...props} />
    </MemoryRouter>,
  )
const wait = () => act(() => vi.advanceTimersByTimeAsync(350))

beforeEach(() => vi.useFakeTimers())
afterEach(() => vi.useRealTimers())

describe('SimilarFoodsNotice', () => {
  it('mantiene la región aria-live montada y vacía sin role', () => {
    const { container } = setup()
    const region = container.querySelector('[aria-live="polite"]')
    expect(region).toBeInTheDocument()
    expect(region).toBeEmptyDOMElement()
    expect(region).not.toHaveAttribute('role')
  })

  it('espera al debounce antes de avisar', async () => {
    setup({ name: 'huevo' })
    expect(screen.queryByText(/Ya tienes/)).toBeNull()
    await wait()
    expect(screen.getByText(/Ya tienes/)).toHaveTextContent('Ya tienes «Huevos».')
  })

  it('avisa de parecidos con enlaces si hay linkTo', async () => {
    setup({ name: 'pechuga pavo', linkTo: (id) => `/alimentos/${id}` })
    await wait()
    expect(screen.getByText(/alimentos parecidos/)).toHaveTextContent('Ya tienes alimentos parecidos: «Pechuga de pavo en lonchas», «Pavo».')
    expect(screen.getByRole('link', { name: '«Pavo»' })).toHaveAttribute('href', '/alimentos/c')
  })

  it('sin linkTo solo hay texto', async () => {
    setup({ name: 'huevo' })
    await wait()
    expect(screen.queryByRole('link')).toBeNull()
  })

  it('ignora el alimento excluido', async () => {
    setup({ name: 'huevo', excludeId: 'a' })
    await wait()
    expect(screen.queryByText(/Ya tienes/)).toBeNull()
  })

  it('el nombre exacto es un aviso con «Abrir» cuando hay enlace', async () => {
    setup({ name: 'huevos', linkTo: (id) => '/mas/alimentos/' + id })
    await wait()
    expect(screen.getByText(/Si es el mismo, ábrelo/)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Abrir «Huevos»' })).toHaveAttribute('href', '/mas/alimentos/a')
  })

  it('sin enlace, el aviso del nombre exacto no ofrece abrir', async () => {
    setup({ name: 'huevos' })
    await wait()
    expect(screen.getByText(/Si es el mismo, ábrelo/)).toBeInTheDocument()
    expect(screen.queryByRole('link')).toBeNull()
  })
})
