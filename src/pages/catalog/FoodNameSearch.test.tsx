import { fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { describe, expect, it, vi } from 'vitest'
import type { MercadonaProduct } from '@/lib/mercadonaFormat'
import { FoodNameSearch } from './FoodNameSearch'
import type { FoodNameSearch as Search } from './useFoodNameSearch'

const HUEVOS: MercadonaProduct = {
  id: '1', name: 'Huevos grandes L', packaging: 'Paquete', thumbnailUrl: null, sizeFormat: 'ud', unitSize: null, totalUnits: 24,
  unitName: 'ud', packSize: null, drainedWeight: null, approx: false, isPack: false, ean: null, categoryId: null,
}

const base: Search = { query: 'huevos', status: 'done', own: { exact: null, similar: [] }, products: [], empty: true }
const withSearch = (patch: Partial<Search>): Search => ({ ...base, ...patch })

function setup(search: Search, linkTo?: (id: string) => string) {
  const onChooseProduct = vi.fn()
  const onManual = vi.fn()
  render(
    <MemoryRouter>
      <FoodNameSearch search={search} onChooseProduct={onChooseProduct} onManual={onManual} linkTo={linkTo} />
    </MemoryRouter>,
  )
  return { onChooseProduct, onManual }
}

describe('FoodNameSearch', () => {
  it('no pinta nada en reposo', () => {
    const { container } = render(<FoodNameSearch search={withSearch({ status: 'idle' })} onChooseProduct={() => {}} onManual={() => {}} />)
    expect(container).toBeEmptyDOMElement()
  })

  it('el duplicado exacto va arriba, Mercadona después y los parecidos tuyos al final', () => {
    setup(
      withSearch({
        own: { exact: { id: 'f1', name: 'Huevos' }, similar: [{ id: 'f2', name: 'Huevos de codorniz' }] },
        products: [HUEVOS],
      }),
    )
    expect(screen.getByRole('heading', { name: 'Parecidos que ya tienes' })).toBeTruthy()
    const text = document.body.textContent ?? ''
    expect(text.indexOf('Ya tienes «Huevos»')).toBeLessThan(text.indexOf('En Mercadona'))
    expect(text.indexOf('En Mercadona')).toBeLessThan(text.indexOf('Parecidos que ya tienes'))
    expect(text.indexOf('Parecidos que ya tienes')).toBeLessThan(text.indexOf('Crear «huevos» a mano'))
    expect(screen.getByText('2 alimentos tuyos y 1 producto de Mercadona')).toBeTruthy()
  })

  it('con linkTo los alimentos propios son enlaces; sin él, solo texto', () => {
    const own = { exact: { id: 'f1', name: 'Huevos' }, similar: [{ id: 'f2', name: 'Huevos de codorniz' }] }
    const { unmount } = render(
      <MemoryRouter>
        <FoodNameSearch search={withSearch({ own })} onChooseProduct={() => {}} onManual={() => {}} linkTo={(id) => `/alimentos/${id}`} />
      </MemoryRouter>,
    )
    expect(screen.getByRole('link', { name: 'Abrir «Huevos»' }).getAttribute('href')).toBe('/alimentos/f1')
    expect(screen.getByRole('link', { name: 'Abrir «Huevos de codorniz»' }).getAttribute('href')).toBe('/alimentos/f2')
    unmount()
    setup(withSearch({ own }))
    expect(screen.queryByRole('link')).toBeNull()
  })

  it('elegir un producto llama a onChooseProduct; su nombre accesible separa nombre y formato', () => {
    const { onChooseProduct } = setup(withSearch({ products: [HUEVOS] }))
    const button = screen.getByRole('button', { name: 'Huevos grandes L, Paquete' })
    fireEvent.click(button)
    expect(onChooseProduct).toHaveBeenCalledWith(HUEVOS)
  })

  it('«Crear a mano» siempre con consulta y llama a onManual', () => {
    const { onManual } = setup(withSearch({ status: 'searching' }))
    fireEvent.click(screen.getByRole('button', { name: 'Crear «huevos» a mano' }))
    expect(onManual).toHaveBeenCalledTimes(1)
  })

  it('enseña el esqueleto mientras busca y no resume nada', () => {
    setup(withSearch({ status: 'searching' }))
    expect(screen.getByRole('status').textContent).toContain('Buscando productos')
  })

  it('si Mercadona falla, avisa y deja los alimentos propios', () => {
    setup(withSearch({ status: 'error', own: { exact: null, similar: [{ id: 'f2', name: 'Huevos de codorniz' }] } }))
    expect(screen.getByText('No hemos podido buscar en Mercadona. Puedes crearlo a mano.')).toBeTruthy()
    expect(screen.getByText('Huevos de codorniz')).toBeTruthy()
    expect(screen.queryByRole('heading', { name: 'En Mercadona' })).toBeNull()
  })

  it('acota los parecidos propios a 3 y «Ver N más» enseña el resto', () => {
    const similar = ['a', 'b', 'c', 'd', 'e'].map((x) => ({ id: x, name: `Huevo ${x}` }))
    setup(withSearch({ own: { exact: null, similar } }))
    expect(screen.queryByText('Huevo d')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Ver 2 más' }))
    expect(screen.getByText('Huevo e')).toBeTruthy()
    expect(screen.queryByRole('button', { name: /Ver \d+ más/ })).toBeNull()
  })

  it('«Crear a mano» va en un pie fijo, no al final de la lista', () => {
    setup(withSearch({ products: [HUEVOS] }))
    expect(screen.getByRole('button', { name: 'Crear «huevos» a mano' }).parentElement?.className).toContain('sticky')
  })
})
