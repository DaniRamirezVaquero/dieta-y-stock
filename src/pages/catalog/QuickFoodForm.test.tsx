import { render, screen } from '@testing-library/react'
import { StrictMode } from 'react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { quickFoodDraft } from '@/lib/foods'
import { openManualFood } from '@/test/openManualFood'
import { makeProduct } from '@/test/productFixtures'
import { QuickFoodForm } from './QuickFoodForm'

vi.mock('@/lib/supabase', () => ({ supabase: {} }))
const mocks = vi.hoisted(() => ({ fetchProductEan: vi.fn(), fetchOffMacros: vi.fn(), lookupByProductName: vi.fn() }))
vi.mock('@/lib/mercadona', () => ({
  searchMercadonaProducts: vi.fn().mockResolvedValue({ data: [], error: null }),
  fetchProductEan: mocks.fetchProductEan,
}))
vi.mock('@/lib/openFoodFacts', () => ({ fetchOffMacros: mocks.fetchOffMacros, OFF_NO_MACROS_MESSAGES: [] }))
vi.mock('@/lib/foodSearch', () => ({ lookupByProductName: mocks.lookupByProductName, lookupFoodMacros: vi.fn() }))

function setup(props: Partial<React.ComponentProps<typeof QuickFoodForm>> = {}) {
  const onSubmit = vi.fn()
  const onCancel = vi.fn()
  render(<QuickFoodForm initial={quickFoodDraft()} backLabel="Volver al plato" onSubmit={onSubmit} onCancel={onCancel} {...props} />)
  return { onSubmit, onCancel, user: userEvent.setup() }
}

describe('QuickFoodForm', () => {
  it('sin nombre no envía y muestra el error', async () => {
    const { onSubmit, user } = setup()
    await user.type(screen.getByLabelText('Nombre'), '{Enter}')
    await user.click(screen.getByRole('button', { name: 'Guardar y usar' }))
    expect(onSubmit).not.toHaveBeenCalled()
    expect(screen.getByRole('alert')).toHaveTextContent('Escribe el nombre del alimento.')
  })

  it('con datos válidos envía el borrador y la entrada validada', async () => {
    const { onSubmit, user } = setup({ initial: quickFoodDraft({ name: 'Arroz' }) })
    await openManualFood()
    await user.type(screen.getByLabelText(/^kcal/i), '240')
    await user.type(screen.getByLabelText(/^proteína/i), '9')
    await user.type(screen.getByLabelText(/^hidratos/i), '44')
    await user.type(screen.getByLabelText(/^grasa/i), '2')
    await user.click(screen.getByRole('button', { name: 'Guardar y usar' }))
    expect(onSubmit).toHaveBeenCalledTimes(1)
    expect(onSubmit.mock.calls[0][1].food).toMatchObject({ name: 'Arroz', kcal_100g: 240 })
  })

  it('un alimento que llega con tienda y sitio ya sale con su propuesta de «Cómo se gasta»', async () => {
    const { onSubmit, user } = setup({
      initial: quickFoodDraft({ name: 'Calabacín', store: 'greengrocer', location: 'fridge' }),
    })
    await openManualFood()
    await user.type(screen.getByLabelText(/^kcal/i), '20')
    await user.type(screen.getByLabelText(/^proteína/i), '1')
    await user.type(screen.getByLabelText(/^hidratos/i), '1')
    await user.type(screen.getByLabelText(/^grasa/i), '0')
    await user.click(screen.getByRole('button', { name: 'Guardar y usar' }))
    // «hay / no hay» no manda «Abierto dura» aunque la nevera lo proponga
    expect(onSubmit.mock.calls[0][1].food).toMatchObject({ stock_mode: 'presence', open_days: null })
  })

  it('«Volver…» cancela y se muestra el error del padre', async () => {
    const { onCancel, user } = setup({
      initial: quickFoodDraft({ skipNameSearch: true }),
      error: { message: 'Ya tienes un alimento con ese nombre.' },
    })
    expect(screen.getByRole('alert')).toHaveTextContent('Ya tienes un alimento')
    await user.click(screen.getByRole('button', { name: 'Volver al plato' }))
    expect(onCancel).toHaveBeenCalled()
  })

  it('con algo escrito, «Volver…» pregunta antes de descartarlo', async () => {
    const { onCancel, user } = setup()
    await user.type(screen.getByLabelText('Nombre'), 'Arroz')

    await user.click(screen.getByRole('button', { name: 'Volver al plato' }))
    expect(screen.getByRole('alertdialog')).toHaveAccessibleName('¿Salir sin guardar el alimento?')
    await user.click(screen.getByRole('button', { name: 'Seguir aquí' }))
    expect(screen.queryByRole('alertdialog')).toBeNull()
    expect(onCancel).not.toHaveBeenCalled()

    await user.click(screen.getByRole('button', { name: 'Volver al plato' }))
    await user.click(screen.getByRole('button', { name: 'Salir' }))
    expect(onCancel).toHaveBeenCalledTimes(1)
  })

  it('ocupado: el botón se bloquea', () => {
    setup({ initial: quickFoodDraft({ skipNameSearch: true }), busy: true })
    expect(screen.getByRole('button', { name: 'Guardando…' })).toBeDisabled()
  })
})

describe('QuickFoodForm con un producto ya elegido', () => {
  const HUMMUS = makeProduct('p1', 'Hummus de garbanzos')
  const prefilled = () => quickFoodDraft({ name: 'hummus', mercadonaProduct: HUMMUS })
  const strict = () =>
    render(
      <StrictMode>
        <QuickFoodForm initial={prefilled()} backLabel="Volver" onSubmit={vi.fn()} onCancel={vi.fn()} />
      </StrictMode>,
    )

  it('pide sus macros una sola vez, también en StrictMode, y los rellena', async () => {
    mocks.fetchProductEan.mockResolvedValue({ data: '8480000123456', error: null })
    mocks.fetchOffMacros.mockResolvedValue({ data: { kcal: 240, protein: 7, carbs: 11, fat: 18 }, error: null })
    strict()

    expect(await screen.findByDisplayValue('240')).toBeInTheDocument()
    expect(screen.getByLabelText('Nombre')).toHaveValue('Hummus de garbanzos')
    expect(mocks.fetchProductEan).toHaveBeenCalledTimes(1)
  })

  it('si no llegan, los campos quedan vacíos y guardar avisa', async () => {
    mocks.fetchProductEan.mockResolvedValue({ data: null, error: { message: 'No hemos podido consultar Mercadona.' } })
    strict()

    expect(await screen.findByText('No hemos podido consultar Mercadona.')).toBeInTheDocument()
    expect(screen.getByLabelText(/^kcal/i)).toHaveValue('')
    await userEvent.click(screen.getByRole('button', { name: 'Guardar y usar' }))
    expect(screen.getAllByRole('alert').length).toBeGreaterThan(1)
  })
})

describe('QuickFoodForm tras «Crear a mano»', () => {
  it('abre la ficha directamente, con «Guardar», sin volver a buscar', () => {
    setup({ initial: quickFoodDraft({ name: 'Tortitas', skipNameSearch: true }) })
    expect(screen.getByText('Tipo')).toBeInTheDocument()
    expect(screen.queryByText('Lo buscamos en tus alimentos y en Mercadona.')).toBeNull()
    expect(screen.getByRole('button', { name: 'Guardar y usar' })).toBeInTheDocument()
  })

  it('mientras busca no sale «Guardar», para no tapar «Crear a mano»', () => {
    setup({ initial: quickFoodDraft({ name: 'Tortitas' }) })
    expect(screen.queryByRole('button', { name: 'Guardar y usar' })).toBeNull()
  })
})
