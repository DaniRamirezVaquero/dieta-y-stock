import { render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import type { MatchedLine } from '@/lib/receipt/receiptMatch'
import { NOT_CHOSEN, type LineDraft } from '@/lib/receipt/reviewDraft'
import { ReceiptLineRow } from './ReceiptLineRow'

const ENTRY: MatchedLine = {
  key: 'PECHUGA 2 UND',
  line: { description: 'PECHUGA 2 UND', count: 2, weightKg: null, amountCents: 500 },
  status: 'new',
  suggestedFoodId: null,
  decision: { action: 'skip' },
}

function renderRow(draft: Partial<LineDraft>) {
  render(
    <ul>
      <ReceiptLineRow
        entry={ENTRY}
        draft={{ action: 'skip', foodId: NOT_CHOSEN, gramsText: '', productId: null, productChosen: false, editing: true, ...draft }}
        foods={[]}
        foodsById={new Map()}
        suggestions={[]}
        product={null}
        error={null}
        onChooseFood={vi.fn()}
        onChooseProduct={vi.fn()}
        onGrams={vi.fn()}
        onIgnore={vi.fn()}
        onEdit={vi.fn()}
        onCreateFood={vi.fn()}
      />
    </ul>,
  )
}

describe('ReceiptLineRow', () => {
  it('una línea sin decidir muestra «No meter en el stock»', () => {
    renderRow({ action: 'skip' })
    expect(screen.getByLabelText('Alimento')).toHaveAccessibleName('Alimento No meter en el stock')
  })

  it('si va al stock con un alimento que ya no está en la lista, no dice «No meter en el stock»', () => {
    renderRow({ action: 'stock', foodId: 'borrado' })
    expect(screen.getByLabelText('Alimento')).toHaveAccessibleName('Alimento Elige un alimento')
  })
})
