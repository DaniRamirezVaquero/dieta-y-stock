import { render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import type { Measurement } from '@/lib/profiles'
import { MeasurementList } from './MeasurementList'

const measurement = (id: string, visit: boolean) => ({ id, measuredOn: `2026-11-1${id}`, source: 'tanita', weightKg: 80, bodyFatPct: null, visit }) as Measurement

describe('MeasurementList', () => {
  it('etiqueta solo las medidas de una visita, aunque no haya otra con la que comparar', () => {
    render(<MeasurementList measurements={[measurement('2', false), measurement('1', true)]} canEdit={false} onEdit={vi.fn()} />)
    expect(screen.getAllByText('Visita')).toHaveLength(1)
  })
})
