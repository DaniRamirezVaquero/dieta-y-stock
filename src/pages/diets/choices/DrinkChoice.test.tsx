import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { makeFood } from '@/test/dayFixtures'
import type { DrinkDraft } from '@/lib/dietChoices'
import { DrinkChoice } from './DrinkChoice'

describe('DrinkChoice', () => {
  it('permite elegir Vaso y mantiene los gramos en el borrador', async () => {
    const onChange = vi.fn()
    const milk = makeFood('milk', 'Leche', 60, 3, 5, 3, { units: [{ id: 'glass', name: 'Vaso', grams: 200 }], portionUnitId: 'glass' })
    function Harness() {
      const [drink, setDrink] = useState<DrinkDraft>({ milkFoodId: 'milk', milkGrams: '200', coffeeFoodId: null })
      return <DrinkChoice foods={[milk]} drink={drink} proposed={false} error={null} onChange={(next) => { setDrink(next); onChange(next) }} />
    }
    render(<Harness />)
    await userEvent.selectOptions(screen.getByLabelText('Unidad'), 'glass')
    await userEvent.clear(screen.getByLabelText('Por persona'))
    await userEvent.type(screen.getByLabelText('Por persona'), '1')
    expect(onChange).toHaveBeenLastCalledWith({ milkFoodId: 'milk', coffeeFoodId: null, milkGrams: '200' })
  })

  it('en una unidad admite decimales y «½», y lo que está a medias no se toma por gramos', async () => {
    const onChange = vi.fn()
    const milk = makeFood('milk', 'Leche', 60, 3, 5, 3, { units: [{ id: 'glass', name: 'Vaso', grams: 200 }], portionUnitId: 'glass' })
    function Harness() {
      const [drink, setDrink] = useState<DrinkDraft>({ milkFoodId: 'milk', milkGrams: '200', coffeeFoodId: null })
      return <DrinkChoice foods={[milk]} drink={drink} proposed={false} error={null} onChange={(next) => { setDrink(next); onChange(next) }} />
    }
    render(<Harness />)
    await userEvent.selectOptions(screen.getByLabelText('Unidad'), 'glass')
    const field = screen.getByLabelText('Por persona')

    await userEvent.clear(field)
    await userEvent.type(field, '1,5')
    expect(field).toHaveValue('1,5')
    expect(onChange).toHaveBeenLastCalledWith(expect.objectContaining({ milkGrams: '300' }))

    await userEvent.clear(field)
    expect(onChange).toHaveBeenLastCalledWith(expect.objectContaining({ milkGrams: '' }))
    await userEvent.type(field, '½')
    expect(onChange).toHaveBeenLastCalledWith(expect.objectContaining({ milkGrams: '100' }))
  })
})
