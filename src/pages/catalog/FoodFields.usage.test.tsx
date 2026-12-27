import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useId, useState, type FormEvent } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { focusInvalid } from '@/lib/forms'
import { emptyFoodDraft, validateFoodDraft, type FoodDraft, type FoodField } from '@/lib/foods'
import type { FailureDetail } from '@/lib/result'
import { FoodFields } from './FoodFields'

vi.mock('@/lib/supabase', () => ({ supabase: {} }))
vi.mock('@/lib/mercadona', () => ({ searchMercadonaProducts: vi.fn(), fetchProductEan: vi.fn() }))
vi.mock('@/lib/openFoodFacts', () => ({ fetchOffMacros: vi.fn(), OFF_NO_MACROS_MESSAGES: [] }))
vi.mock('@/lib/foodSearch', () => ({ lookupByProductName: vi.fn(), lookupFoodMacros: vi.fn().mockResolvedValue({ data: [], error: null }) }))

let current: FoodDraft
const FILLED = { name: 'Leche', kcal: '46', protein: '3', carbs: '5', fat: '2' }

function Harness({ initial }: { initial: Partial<FoodDraft> }) {
  const errorId = useId()
  const [draft, setDraft] = useState<FoodDraft>({ ...emptyFoodDraft(), ...initial })
  const [error, setError] = useState<FailureDetail | null>(null)
  current = draft
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError(validateFoodDraft(draft).error)
    focusInvalid(event.currentTarget)
  }
  return (
    <form onSubmit={submit}>
      <FoodFields
        draft={draft}
        onChange={(change) => setDraft((before) => ({ ...before, ...change }))}
        invalid={(field: FoodField) => (error?.field === field ? errorId : undefined)}
        footer={
          <>
            {error && (
              <p id={errorId} role="alert">
                {error.message}
              </p>
            )}
            <button type="submit">Guardar</button>
          </>
        }
      />
    </form>
  )
}

const save = () => userEvent.click(screen.getByRole('button', { name: 'Guardar' }))

describe('FoodFields: cómo se gasta', () => {
  it('las cuatro opciones están a la vista, sin abrir «Más ajustes»', () => {
    render(<Harness initial={FILLED} />)
    const usage = screen.getByRole('group', { name: 'Cómo se gasta' })
    for (const name of ['Se pesa', 'Por unidades', 'Por envases', 'Hay o no hay']) expect(within(usage).getByRole('radio', { name })).toBeVisible()
  })

  it('«Básico de despensa» oculta los modos y al desmarcarlo vuelve el que había', async () => {
    render(<Harness initial={{ ...FILLED, id: 'f1', stockMode: 'presence' }} />)
    await userEvent.click(screen.getByRole('checkbox', { name: 'Básico de despensa' }))
    expect(screen.queryByRole('radio')).toBeNull()
    await userEvent.click(screen.getByRole('checkbox', { name: 'Básico de despensa' }))
    expect(screen.getByRole('radio', { name: 'Hay o no hay' })).toBeChecked()
  })

  it('«Por unidades» pide la unidad, guarda weighed y al reabrir se deduce de la rebanada', async () => {
    render(<Harness initial={{ ...FILLED, name: 'Pan de molde' }} />)
    await userEvent.click(screen.getByRole('radio', { name: 'Por unidades' }))
    await save()
    expect(screen.getByRole('alert')).toHaveTextContent('Falta cómo se llama la unidad.')
    await vi.waitFor(() => expect(screen.getByLabelText('Se llama')).toHaveFocus())
    await userEvent.type(screen.getByLabelText('Se llama'), 'rebanada')
    await save()
    await vi.waitFor(() => expect(screen.getByLabelText('Pesa (g)')).toHaveFocus())
    await userEvent.type(screen.getByLabelText('Pesa (g)'), '30')
    await save()
    expect(screen.queryByRole('alert')).toBeNull()
    expect(current).toMatchObject({ stockMode: 'weighed', usageChoice: 'units', portionUnit: 'rebanada' })
  })

  it('un weighed con rebanada abre en «Por unidades» y con vaso en «Se pesa»', () => {
    const { unmount } = render(
      <Harness initial={{ ...FILLED, id: 'f1', portionUnit: 'Rebanada', units: [{ key: 'a', name: 'Rebanada', grams: '30' }] }} />,
    )
    expect(screen.getByRole('radio', { name: 'Por unidades' })).toBeChecked()
    expect(screen.getByText('Una unidad: rebanada de 30 g')).toBeVisible()
    unmount()
    render(<Harness initial={{ ...FILLED, id: 'f2', portionUnit: 'Vaso', units: [{ key: 'a', name: 'Vaso', grams: '200' }] }} />)
    expect(screen.getByRole('radio', { name: 'Se pesa' })).toBeChecked()
  })

  it('«Por envases» pide el envase, y sin él no se guarda y el foco va al campo', async () => {
    render(<Harness initial={FILLED} />)
    await userEvent.click(screen.getByRole('radio', { name: 'Por envases' }))
    await save()
    expect(screen.getByRole('alert')).toHaveTextContent('Falta cómo se llama el envase.')
    await vi.waitFor(() => expect(screen.getByLabelText('Se llama')).toHaveFocus())
    await userEvent.type(screen.getByLabelText('Se llama'), 'brick')
    await save()
    await vi.waitFor(() => expect(screen.getByLabelText('Trae (g)')).toHaveFocus())
    await userEvent.type(screen.getByLabelText('Trae (g)'), '1000')
    await save()
    expect(screen.queryByRole('alert')).toBeNull()
    expect(current.purchaseUnit).toBe('brick')
  })

  it('el aviso dice qué macro falta y le lleva el foco', async () => {
    render(<Harness initial={{ ...FILLED, carbs: '' }} />)
    await save()
    expect(screen.getByRole('alert')).toHaveTextContent('Faltan los hidratos.')
    await vi.waitFor(() => expect(screen.getByLabelText('Hidratos en gramos')).toHaveFocus())
  })

  it('el envase a medias que ya no se ve no roba el foco a la unidad que falla', async () => {
    const units = [{ key: 'p', name: 'bote', grams: '', envase: true }, { key: 'b', name: 'taza', grams: '' }]
    render(<Harness initial={{ ...FILLED, units, purchaseUnit: 'bote' }} />)
    await save()
    const row = screen.getByRole('group', { name: 'Unidad 2: taza' })
    await vi.waitFor(() => expect(within(row).getByLabelText('Gramos')).toHaveFocus())
  })

  it('un error en las unidades caseras lleva el foco al campo que falla', async () => {
    render(<Harness initial={{ ...FILLED, units: [{ key: 'a', name: 'vaso', grams: '200' }, { key: 'b', name: 'taza', grams: '' }] }} />)
    await save()
    const row = screen.getByRole('group', { name: 'Unidad 2: taza' })
    await vi.waitFor(() => expect(within(row).getByLabelText('Gramos')).toHaveFocus())
  })
})
