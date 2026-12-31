import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { ReviewStock } from './ReviewStock'

const show = (attention: string | null, note: string | null = null) =>
  render(
    <ReviewStock open={false} onToggle={() => undefined} attention={attention} note={note}>
      contenido
    </ReviewStock>,
  )
const button = () => screen.getByRole('button', { name: /Revisar stock/ })

describe('ReviewStock', () => {
  it('sin nada que mirar, «Todo en orden»', () => {
    show(null)
    expect(button()).toHaveTextContent('Todo en orden')
  })

  it('un resto por revisar se anuncia en neutro (issue 420)', () => {
    show(null, '1 resto por revisar')
    expect(button()).toHaveTextContent('1 resto por revisar')
    expect(button()).not.toHaveClass('bg-warning-soft')
  })

  it('una atención de verdad manda sobre los restos', () => {
    show('Falta stock', '2 restos por revisar')
    expect(button()).toHaveTextContent('Falta stock')
    expect(button()).not.toHaveTextContent('restos')
    expect(button()).toHaveClass('bg-warning-soft')
  })
})
