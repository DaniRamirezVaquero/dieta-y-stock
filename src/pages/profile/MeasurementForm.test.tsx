import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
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
  chestCm: null,
  bicepsRightCm: null,
  bicepsLeftCm: null,
  quadRightCm: null,
  quadLeftCm: null,
  gluteCm: null,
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

describe('MeasurementForm: perímetros (fase 43 C)', () => {
  it('trae la sección «Perímetros» con la lista cerrada y cerrada si no hay ninguno', () => {
    form(null, 'manual')
    const summary = screen.getByText('Perímetros')
    expect(summary.closest('details')).not.toHaveAttribute('open')
    for (const label of ['Cintura', 'Cadera', 'Pecho', 'Glúteo', 'Bíceps D', 'Bíceps I', 'Cuádriceps D', 'Cuádriceps I']) {
      expect(screen.getByLabelText(`${label} (cm)`)).toBeInTheDocument()
    }
    expect(screen.queryByLabelText(/Cuello|Antebrazo|Gemelo/)).toBeNull()
  })

  it('se abre sola si la medida ya traía alguno', () => {
    form({ ...IMPORTED, chestCm: 104 }, 'manual')
    expect(screen.getByText('Perímetros').closest('details')).toHaveAttribute('open')
    expect(screen.getByLabelText('Pecho (cm)')).toHaveValue('104')
  })

  it('guarda solo lo que se mide y deja el resto en null', async () => {
    const onSubmit = vi.fn().mockResolvedValue(null)
    render(<MeasurementForm initial={null} defaultSource="manual" today="2026-11-14" onSubmit={onSubmit} onCancel={vi.fn()} />)
    await userEvent.type(screen.getByLabelText('Peso (kg)'), '77,6')
    await userEvent.type(screen.getByLabelText('Bíceps D (cm)'), '37,2')
    await userEvent.click(screen.getByRole('button', { name: 'Guardar medida' }))
    expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({ weightKg: 77.6, bicepsRightCm: 37.2, bicepsLeftCm: null, chestCm: null, waistCm: null }))
  })
})

describe('MeasurementForm: visita con el nutricionista (fase 59)', () => {
  it('parte sin marcar y guarda la marca', async () => {
    const onSubmit = vi.fn().mockResolvedValue(null)
    render(<MeasurementForm initial={IMPORTED} defaultSource="manual" today="2026-11-14" onSubmit={onSubmit} onCancel={vi.fn()} />)
    const box = screen.getByRole('checkbox', { name: 'Visita con el nutricionista' })
    expect(box).not.toBeChecked()
    expect(box).toHaveAccessibleDescription('Su resumen contará desde este día.')

    await userEvent.click(box)
    await userEvent.click(screen.getByRole('button', { name: 'Guardar medida' }))

    expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({ visit: true }))
  })

  it('al editar una visita parte marcada', () => {
    form({ ...IMPORTED, visit: true }, 'manual')
    expect(screen.getByRole('checkbox', { name: 'Visita con el nutricionista' })).toBeChecked()
  })
})

describe('MeasurementForm: salto respecto a la anterior (issue 334)', () => {
  it('avisa antes de guardar y guarda al repetir', async () => {
    const onSubmit = vi.fn().mockResolvedValue(null)
    render(<MeasurementForm initial={null} defaultSource="manual" today="2026-11-14" history={[IMPORTED]} onSubmit={onSubmit} onCancel={vi.fn()} />)
    await userEvent.type(screen.getByLabelText('Peso (kg)'), '95')
    await userEvent.click(screen.getByRole('button', { name: 'Guardar medida' }))
    expect(screen.getByRole('alert')).toHaveTextContent(/Peso: 95 kg.*eran 80.*vuelve a pulsar/)
    expect(onSubmit).not.toHaveBeenCalled()

    await userEvent.click(screen.getByRole('button', { name: 'Guardar medida' }))
    expect(onSubmit).toHaveBeenCalledTimes(1)
  })
})
