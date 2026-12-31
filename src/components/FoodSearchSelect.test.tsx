import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { makeFood } from '@/test/dayFixtures'
import { makeProduct } from '@/test/productFixtures'

const { search } = vi.hoisted(() => ({ search: vi.fn() }))
vi.mock('@/lib/mercadona', () => ({ searchMercadonaProducts: search }))

import { FoodSearchSelect } from './FoodSearchSelect'

const MILKS = ['coco', 'desnatada', 'entera', 'evaporada', 'sin lactosa', 'de soja', 'de avena'].map((kind) =>
  makeFood(`f-${kind}`, `Leche ${kind}`, 50, 3, 5, 2),
)
const HUMMUS = makeProduct('p-hummus', 'Hummus de garbanzos')
const LINKED = makeProduct('p-batido', 'Leche entera Asturiana')
const SHAKE = makeFood('f-batido', 'Batido de vainilla', 60, 4, 8, 1, { mercadonaProduct: LINKED })

type Props = Partial<Parameters<typeof FoodSearchSelect>[0]>

function setup(props: Props = {}) {
  const onChange = vi.fn()
  const onCreate = vi.fn()
  function Harness() {
    const [value, setValue] = useState('')
    return (
      <FoodSearchSelect
        label="Alimento"
        placeholder="Elige un alimento"
        foods={MILKS}
        value={value}
        onChange={(next) => {
          setValue(next)
          onChange(next)
        }}
        onCreate={onCreate}
        {...props}
      />
    )
  }
  render(<Harness />)
  return { user: userEvent.setup(), onChange, onCreate }
}

async function open(user: ReturnType<typeof userEvent.setup>, query?: string) {
  await user.click(screen.getByRole('button', { name: /^Alimento/ }))
  const sheet = screen.getByRole('dialog')
  if (query) await user.type(within(sheet).getByLabelText('Buscar'), query)
  return sheet
}

// El texto de la hoja en orden de pantalla, para comprobar qué va antes.
const position = (sheet: HTMLElement, text: string) => sheet.textContent.indexOf(text)

beforeEach(() => {
  search.mockReset()
  search.mockResolvedValue({ data: [], error: null })
})

describe('FoodSearchSelect', () => {
  it('no ofrece como nuevo el producto de un alimento que existe pero aquí no se elige', async () => {
    search.mockResolvedValue({ data: [LINKED, HUMMUS], error: null })
    const { user } = setup({ alsoLinked: [SHAKE] })
    const sheet = await open(user, 'le')

    expect(await within(sheet).findByRole('button', { name: /Hummus/ })).toBeInTheDocument()
    expect(within(sheet).queryByRole('button', { name: /Asturiana/ })).not.toBeInTheDocument()
  })

  it('si lo único encontrado es de un alimento que aquí no se elige, no dice que no existe', async () => {
    search.mockResolvedValue({ data: [LINKED], error: null })
    const { user } = setup({ alsoLinked: [SHAKE] })
    const sheet = await open(user, 'asturiana')

    expect(await within(sheet).findByRole('button', { name: 'Crear «Asturiana» a mano' })).toBeInTheDocument()
    await waitFor(() => expect(within(sheet).queryByRole('status')).not.toBeInTheDocument())
    expect(within(sheet).queryByText('No está en tus alimentos ni en Mercadona.')).not.toBeInTheDocument()
  })

  it('si no queda nada que enseñar, dice «Sin resultados» en vez de dejar la lista en blanco', async () => {
    search.mockResolvedValue({ data: [LINKED], error: null })
    const { user } = setup({ alsoLinked: [SHAKE] })
    const sheet = await open(user, 'asturiana')

    expect(await within(sheet).findByText('Sin resultados para «asturiana»')).toBeInTheDocument()
  })

  it('sin escribir enseña «Crear alimento nuevo…» arriba y toda la lista, sin pie ni búsqueda fuera', async () => {
    const { user, onCreate } = setup()
    const sheet = await open(user)

    expect(position(sheet, 'Crear alimento nuevo…')).toBeLessThan(position(sheet, 'Leche coco'))
    expect(within(sheet).getByRole('button', { name: 'Leche de avena' })).toBeInTheDocument()
    expect(within(sheet).queryByRole('button', { name: /a mano/ })).not.toBeInTheDocument()
    expect(search).not.toHaveBeenCalled()

    await user.click(within(sheet).getByRole('button', { name: 'Crear alimento nuevo…' }))
    expect(onCreate).toHaveBeenCalledWith({ name: '' })
  })

  it('al buscar van «Tus alimentos», «En Mercadona» y el pie, y se oculta la opción de arriba', async () => {
    search.mockResolvedValue({ data: [HUMMUS], error: null })
    const { user } = setup()
    const sheet = await open(user, 'leche')
    await within(sheet).findByRole('button', { name: /^Hummus de garbanzos,/ })

    expect(search).toHaveBeenCalledWith('leche', 'food')
    expect(position(sheet, 'Tus alimentos')).toBeLessThan(position(sheet, 'En Mercadona'))
    expect(position(sheet, 'En Mercadona')).toBeLessThan(position(sheet, 'Crear «Leche» a mano'))
    expect(within(sheet).queryByRole('button', { name: 'Crear alimento nuevo…' })).not.toBeInTheDocument()
  })

  it('enseña 3 de lo propio y «Ver 4 más»', async () => {
    const { user } = setup()
    const sheet = await open(user, 'leche')
    const own = within(sheet).getByRole('list', { name: 'Tus alimentos' })
    expect(within(own).getAllByRole('listitem')).toHaveLength(3)

    await user.click(within(sheet).getByRole('button', { name: 'Ver 4 más' }))
    expect(within(own).getAllByRole('listitem')).toHaveLength(7)
  })

  it('un producto ya vinculado no se repite: sale como alimento propio aunque no coincida el nombre', async () => {
    search.mockResolvedValue({ data: [LINKED], error: null })
    const { user, onChange } = setup({ foods: [SHAKE] })
    const sheet = await open(user, 'asturiana')
    const own = await within(sheet).findByRole('button', { name: 'Batido de vainilla' })

    expect(within(sheet).queryByText('En Mercadona')).not.toBeInTheDocument()
    await user.click(own)
    expect(onChange).toHaveBeenCalledWith('f-batido')
  })

  it('tocar un producto pide crearlo con él y cierra la hoja', async () => {
    search.mockResolvedValue({ data: [HUMMUS], error: null })
    const { user, onCreate } = setup()
    const sheet = await open(user, 'hummus')
    await user.click(await within(sheet).findByRole('button', { name: /^Hummus de garbanzos,/ }))

    expect(onCreate).toHaveBeenCalledWith({ name: 'Hummus de garbanzos', product: HUMMUS })
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('el pie crea a mano con lo escrito', async () => {
    const { user, onCreate } = setup()
    const sheet = await open(user, 'pan de la abuela')
    await user.click(within(sheet).getByRole('button', { name: 'Crear «Pan de la abuela» a mano' }))

    expect(onCreate).toHaveBeenCalledWith({ name: 'Pan de la abuela', manual: true })
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('sin haber buscado en Mercadona, la ficha todavía tiene que hacerlo', async () => {
    const { user, onCreate } = setup({ mercadona: false })
    const sheet = await open(user, 'pan de la abuela')
    await user.click(within(sheet).getByRole('button', { name: 'Crear «Pan de la abuela» a mano' }))

    expect(onCreate).toHaveBeenCalledWith({ name: 'Pan de la abuela' })
  })

  it('sin nada en ningún sitio lo dice', async () => {
    const { user } = setup()
    const sheet = await open(user, 'tofu')

    expect(await within(sheet).findByText('No está en tus alimentos ni en Mercadona.')).toBeInTheDocument()
  })

  it('si Mercadona falla avisa, y lo propio y el pie siguen', async () => {
    search.mockResolvedValue({ data: null, error: { message: 'x' } })
    const { user, onChange } = setup()
    const sheet = await open(user, 'coco')

    expect(await within(sheet).findByText('No hemos podido buscar en Mercadona.')).toBeInTheDocument()
    expect(within(sheet).getByRole('button', { name: 'Crear «Coco» a mano' })).toBeInTheDocument()
    await user.click(within(sheet).getByRole('button', { name: 'Leche coco' }))
    expect(onChange).toHaveBeenCalledWith('f-coco')
  })

  it('con mercadona={false} no llama a la red y «Dejar para luego» sigue a la vista', async () => {
    const { user } = setup({ mercadona: false, extraOptions: [{ value: 'skip', label: 'Dejar para luego', pinned: true }] })
    const sheet = await open(user, 'tofu')
    await new Promise((resolve) => setTimeout(resolve, 350))

    expect(search).not.toHaveBeenCalled()
    expect(within(sheet).getByRole('button', { name: 'Dejar para luego' })).toBeInTheDocument()
    expect(within(sheet).getByText('Sin resultados para «tofu»')).toBeInTheDocument()
  })

  it('las opciones extra sueltas se buscan junto a lo propio', async () => {
    const { user, onChange } = setup({ extraOptions: [{ value: 'dish:1', label: 'Arroz con leche', group: 'Platos' }] })
    const sheet = await open(user, 'arroz')
    await user.click(within(sheet).getByRole('button', { name: 'Arroz con leche' }))

    expect(onChange).toHaveBeenCalledWith('dish:1')
  })

  it('lo elegido sigue en el desplegable aunque se cierre con otra búsqueda escrita', async () => {
    const { user } = setup()
    await user.click(within(await open(user)).getByRole('button', { name: 'Leche coco' }))

    const sheet = await open(user, 'hummus')
    await user.click(within(sheet).getByRole('button', { name: 'Cerrar' }))

    expect(screen.getByRole('button', { name: /^Alimento Leche coco/ })).toBeInTheDocument()
  })

  it('Intro elige solo si queda exactamente una opción propia', async () => {
    const { user, onChange } = setup()
    const sheet = await open(user, 'leche')
    await user.keyboard('{Enter}')
    expect(onChange).not.toHaveBeenCalled()

    await user.clear(within(sheet).getByLabelText('Buscar'))
    await user.type(within(sheet).getByLabelText('Buscar'), 'coco{Enter}')
    expect(onChange).toHaveBeenCalledWith('f-coco')
  })
})
