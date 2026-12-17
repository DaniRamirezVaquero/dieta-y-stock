import { describe, expect, it } from 'vitest'
import { cn } from './utils'

describe('cn', () => {
  it('combina clases y descarta valores falsy', () => {
    expect(cn('px-2', false, undefined, 'py-1')).toBe('px-2 py-1')
  })

  it('resuelve conflictos de Tailwind quedándose con la última clase', () => {
    expect(cn('px-2', 'px-4')).toBe('px-4')
  })

  it('no confunde los tamaños de letra propios con un color', () => {
    expect(cn('text-label text-muted-foreground')).toBe('text-label text-muted-foreground')
    expect(cn('text-quantity', true && 'text-muted-foreground')).toBe('text-quantity text-muted-foreground')
    expect(cn('text-body', 'text-label')).toBe('text-label')
  })
})
