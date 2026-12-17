import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { PersonDot } from './PersonDot'

describe('PersonDot', () => {
  it('muestra siempre el nombre junto al punto', () => {
    render(<PersonDot name="Pareja" person={2} />)

    expect(screen.getByText('Pareja')).toBeInTheDocument()
  })
})
