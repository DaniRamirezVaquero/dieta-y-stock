import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Measurement } from '@/lib/profiles'
import { MeasurementForm } from './MeasurementForm'

afterEach(cleanup)

const IMPORTED: Measurement = {
  id: 'm1',
  userId: 'u1',
  measuredOn: '2026-11-10',
  source: 'health_connect',
  weightKg: 80,
  bodyFatPct: null,
  muscleMassKg: null,
  boneMassKg: null,
  waterPct: null,
  visceralFat: null,
  deviceBmrKcal: null,
  waistCm: null,
  hipCm: null,
  notes: null,
}

const form = (initial: Measurement | null, defaultSource: Measurement['source']) =>
  render(
    <MeasurementForm initial={initial} defaultSource={defaultSource} today="2026-11-14" onSubmit={vi.fn()} onCancel={vi.fn()} />,
  )

describe('MeasurementForm: origen', () => {
  it('no ofrece Health Connect como origen', () => {
    form(null, 'manual')
    expect(screen.queryByRole('button', { name: 'Health Connect' })).toBeNull()
    expect(screen.getByRole('button', { name: 'A mano' })).toBeInTheDocument()
  })

  it('al corregir una medida importada, el origen pasa a «A mano»', () => {
    form(IMPORTED, 'manual')
    expect(screen.getByRole('button', { name: 'A mano' })).toHaveAttribute('aria-pressed', 'true')
  })

  it('si la última medida era de Health Connect, la nueva parte de «A mano»', () => {
    form(null, 'health_connect')
    expect(screen.getByRole('button', { name: 'A mano' })).toHaveAttribute('aria-pressed', 'true')
  })
})
