import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { GroupedReview } from './GroupedReview'

describe('GroupedReview', () => {
  it('no pinta nada si la dieta no ha juntado nada', () => {
    const { container } = render(<GroupedReview grouped={[]} />)

    expect(container).toBeEmptyDOMElement()
  })

  it('dice qué nombres han quedado en cada genérico', () => {
    render(
      <GroupedReview
        grouped={[
          { generic: 'Fruta', from: ['Manzana', 'Pera'] },
          { generic: 'Semillas', from: [] },
        ]}
      />,
    )

    expect(screen.getByRole('heading', { name: 'Juntado en un genérico (2)' })).toBeInTheDocument()
    const items = screen.getAllByRole('listitem')
    expect(items[0]).toHaveTextContent('FrutaManzana · Pera')
    expect(items[1]).toHaveTextContent(/^Semillas$/)
  })
})
