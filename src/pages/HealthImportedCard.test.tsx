import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import type { ImportedSummary } from '@/lib/healthImported'
import { HealthImportedCard, IMPORTED_EMPTY_TEXT, IMPORTED_SHORT_TEXT } from './HealthImportedCard'

const BASE: ImportedSummary = {
  state: 'ready',
  discardedDays: [],
  averageActiveKcal: 761.4,
  averageTotalKcal: 2255.2,
  daysWithData: 6,
  minDays: 5,
  windowDays: 14,
  enough: true,
  lastActivityDay: '2026-11-19',
  lastMeasurement: { measuredOn: '2026-11-18', weightKg: 72.4, bodyFatPct: 18.2 },
}

const show = (summary: ImportedSummary) => render(<HealthImportedCard summary={summary} today="2026-11-20" />)

describe('HealthImportedCard', () => {
  it('sin datos aún invita a sincronizar y no pinta cifras', () => {
    show({ ...BASE, state: 'empty', averageActiveKcal: null, averageTotalKcal: null, daysWithData: 0, enough: false, lastActivityDay: null, lastMeasurement: null })
    expect(screen.getByText(IMPORTED_EMPTY_TEXT)).toBeInTheDocument()
    expect(screen.queryByText('Días con datos')).not.toBeInTheDocument()
  })

  it('con datos suficientes muestra media, días, último día y última medida', () => {
    show(BASE)
    expect(screen.getByText('Media de kcal totales (14 días)')).toBeInTheDocument()
    expect(screen.getByText(/^2\.?255 kcal$/)).toBeInTheDocument()
    expect(screen.getByText('Media de kcal activas (solo diagnóstico)')).toBeInTheDocument()
    expect(screen.getByText('761 kcal')).toBeInTheDocument()
    expect(screen.getByText('6 de 14')).toBeInTheDocument()
    expect(screen.getByText('19 nov')).toBeInTheDocument()
    expect(screen.getByText('72,4 kg · 18,2 % de grasa · 18 nov')).toBeInTheDocument()
    expect(screen.queryByText(IMPORTED_SHORT_TEXT)).not.toBeInTheDocument()
  })

  it('con menos de 5 días avisa de que el objetivo no usa la actividad', () => {
    show({ ...BASE, state: 'insufficient', daysWithData: 3, enough: false })
    expect(screen.getByText('3 de 14')).toBeInTheDocument()
    expect(screen.getByText(IMPORTED_SHORT_TEXT)).toBeInTheDocument()
  })

  it('sin kcal activas, sin último día ni medida, lo dice con palabras', () => {
    show({ ...BASE, state: 'insufficient', averageActiveKcal: null, averageTotalKcal: null, daysWithData: 0, enough: false, lastActivityDay: null, lastMeasurement: { measuredOn: '2026-11-18', weightKg: 72, bodyFatPct: null } })
    expect(screen.getAllByText('Sin datos')).toHaveLength(2)
    expect(screen.getByText('Ninguno')).toBeInTheDocument()
    expect(screen.getByText('72 kg · 18 nov')).toBeInTheDocument()
  })

  it('sin medida de Health Connect dice «Ninguna»', () => {
    show({ ...BASE, lastMeasurement: null })
    expect(screen.getByText('Ninguna')).toBeInTheDocument()
  })

  it('lista los días descartados con su motivo', () => {
    show({
      ...BASE,
      discardedDays: [
        { day: '2026-11-17', kcal: 1500, reason: 'high' },
        { day: '2026-11-16', kcal: 10, reason: 'low' },
      ],
    })
    expect(screen.getByText(/Días descartados por atípicos \(2\)/)).toBeInTheDocument()
    expect(screen.getByText(/por encima de .*1\.?200 kcal: fuentes duplicadas/)).toBeInTheDocument()
    expect(screen.getByText(/por debajo de 50 kcal: reloj sin llevar o sin sincronizar/)).toBeInTheDocument()
  })

  it('sin días descartados no enseña la lista', () => {
    show({ ...BASE, discardedDays: [] })
    expect(screen.queryByText(/Días descartados/)).not.toBeInTheDocument()
  })
})
