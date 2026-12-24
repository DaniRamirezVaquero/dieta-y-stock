import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { readerReport } from '@/test/readerFixtures'
import { FeedbackCard } from './FeedbackCard'

describe('FeedbackCard', () => {
  it('enseña la última revisión contestada, la anterior y la nota', () => {
    const feedback = [
      { day: '2026-12-24', hunger: 2, energy: 2, digestion: null, note: 'Las cenas del finde.' },
      { day: '2026-12-10', hunger: 3, energy: null, digestion: 2, note: null },
    ]
    render(<FeedbackCard report={readerReport({ feedback })} />)
    expect(screen.getByRole('heading', { name: 'Cómo se ha encontrado' })).toBeInTheDocument()
    expect(screen.getByText('Contestado el 24 de diciembre')).toBeInTheDocument()
    expect(screen.getByText('antes: mucha')).toBeInTheDocument()
    expect(screen.getByText('«Las cenas del finde.»')).toBeInTheDocument()
  })

  it('sin ninguna contestada no se pinta', () => {
    const { container } = render(<FeedbackCard report={readerReport()} />)
    expect(container).toBeEmptyDOMElement()
  })
})
