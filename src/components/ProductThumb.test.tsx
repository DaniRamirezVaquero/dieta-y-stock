import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { ProductThumb } from './ProductThumb'

const URL = 'https://prod-mercadona.imgix.net/images/a.jpg?fit=crop&h=300&w=300'

describe('ProductThumb', () => {
  it('pinta la foto ligera sin referrer ni texto alternativo', () => {
    const { container } = render(<ProductThumb url={URL} />)
    const img = container.querySelector('img')
    expect(img).not.toBeNull()
    expect(img?.getAttribute('src')).toContain('w=80')
    expect(img?.getAttribute('referrerpolicy')).toBe('no-referrer')
    expect(img?.getAttribute('alt')).toBe('')
    expect(img?.getAttribute('width')).toBe('40')
  })

  it('sin URL o con URL ajena deja el icono', () => {
    const { rerender } = render(<ProductThumb url={null} />)
    expect(screen.getByTestId('product-thumb-fallback')).toBeTruthy()
    rerender(<ProductThumb url="https://evil.example/x.jpg" />)
    expect(screen.getByTestId('product-thumb-fallback')).toBeTruthy()
  })

  it('con fallback="none" no dibuja nada sin foto ni si falla', () => {
    const { container, rerender } = render(<ProductThumb url={null} fallback="none" />)
    expect(container.firstChild).toBeNull()
    rerender(<ProductThumb url={URL} fallback="none" />)
    fireEvent.error(container.querySelector('img') as HTMLImageElement)
    expect(container.firstChild).toBeNull()
  })

  it('si cambia la URL tras un fallo, la foto nueva se intenta (C10)', () => {
    const other = 'https://prod-mercadona.imgix.net/images/b.jpg?fit=crop&h=300&w=300'
    const { container, rerender } = render(<ProductThumb url={URL} />)
    fireEvent.error(container.querySelector('img') as HTMLImageElement)
    expect(container.querySelector('img')).toBeNull()
    rerender(<ProductThumb url={other} />)
    expect(container.querySelector('img')?.getAttribute('src')).toContain('b.jpg')
  })

  it('si la foto falla, cambia al icono', () => {
    const { container } = render(<ProductThumb url={URL} size={48} />)
    fireEvent.error(container.querySelector('img') as HTMLImageElement)
    expect(container.querySelector('img')).toBeNull()
    expect(screen.getByTestId('product-thumb-fallback').getAttribute('style')).toContain('48px')
  })
})
