import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { describe, expect, it, vi } from 'vitest'
import { buildDayView } from '@/lib/dayView'
import { DAY, dayData } from '@/test/dayData'
import { DaySummary } from './DaySummary'

vi.mock('@/lib/proteinForecast', () => ({
  proteinLow: () => ({ meal: 'snack', dose: { grams: 25 }, upgrade: false, forecastG: 127, targetG: 124 }),
  proteinForecast: vi.fn(),
}))

const view = buildDayView(dayData({}), DAY)
const [daniel] = view.people

function renderSummary() {
  render(
    <MemoryRouter>
      <DaySummary view={view} people={[daniel]} menu={view.menu} confirmations={[]} date={DAY} now={new Date(`${DAY}T12:00:00`)} isToday />
    </MemoryRouter>,
  )
}

describe('DaySummary y la proteína', () => {
  it('el panel de macros ya no propone qué añadir: eso va en la tarjeta de la comida', async () => {
    renderSummary()
    await userEvent.click(screen.getByRole('button', { name: /comido/ }))
    expect(screen.queryByText('Puedes añadir:')).not.toBeInTheDocument()
  })

  // Auditoría UI/UX 12-12-2026: salía tres veces en «Hoy»; quedan la fila flotante y la tarjeta de la comida.
  it('no repite el aviso de proteína baja bajo las barras', () => {
    renderSummary()
    expect(screen.queryByText(/de proteína \(objetivo/)).not.toBeInTheDocument()
    expect(screen.queryByRole('link')).not.toBeInTheDocument()
  })
})
