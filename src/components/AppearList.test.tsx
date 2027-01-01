import { render, screen, waitFor } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { AppearList } from './AppearList'

const rows = (...names: string[]) => <AppearList items={names.map((name) => ({ key: name, node: <span>{name}</span> }))} />

describe('AppearList', () => {
  it('lo común no se vuelve a montar, lo que se va se pliega y lo nuevo se abre', async () => {
    const { rerender } = render(rows('Huevo', 'Pan'))
    const bread = screen.getByText('Pan')
    rerender(rows('Yogur', 'Pan'))
    expect(screen.getByText('Pan')).toBe(bread)
    expect(screen.getByText('Huevo').closest('[aria-hidden="true"]')).not.toBeNull()
    expect(screen.getByText('Yogur').closest('[data-enter]')).not.toBeNull()
    await waitFor(() => expect(screen.queryByText('Huevo')).toBeNull())
  })
  it('lo que vuelve se enseña otra vez', async () => {
    const { rerender } = render(rows('Huevo', 'Pan'))
    rerender(rows('Pan'))
    rerender(rows('Huevo', 'Pan'))
    expect(screen.getByText('Huevo').closest('[aria-hidden="true"]')).toBeNull()
  })
})
