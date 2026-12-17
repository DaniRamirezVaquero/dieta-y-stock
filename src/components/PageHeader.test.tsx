import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { PageHeader } from './PageHeader'

describe('PageHeader', () => {
  it('muestra el título y el subtítulo', () => {
    render(<PageHeader title="Plan" subtitle="Lo que toca esta semana" />)

    expect(screen.getByRole('heading', { level: 1, name: 'Plan' })).toBeInTheDocument()
    expect(screen.getByText('Lo que toca esta semana')).toBeInTheDocument()
  })

  it('muestra la acción si la hay', () => {
    render(<PageHeader title="Plan" action={<button>Ajustes</button>} />)

    expect(screen.getByRole('button', { name: 'Ajustes' })).toBeInTheDocument()
  })

  it('con focusOnMount lleva el foco al título', () => {
    render(<PageHeader title="Revisa la dieta" focusOnMount />)

    expect(screen.getByRole('heading', { level: 1 })).toHaveFocus()
  })

  it('sin focusOnMount no toca el foco ni hace el título enfocable', () => {
    render(<PageHeader title="Plan" />)

    expect(screen.getByRole('heading', { level: 1 })).not.toHaveFocus()
    expect(screen.getByRole('heading', { level: 1 })).not.toHaveAttribute('tabindex')
  })
})
