import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import type { Measurement, Profile } from '@/lib/profiles'
import { targetFor } from '@/lib/targets'
import { ProfileForm } from './ProfileForm'

const profile: Profile = {
  userId: 'u1',
  sex: 'male',
  birthDate: '1990-01-01',
  heightCm: 180,
  activityLevel: 'light',
  useHealthActivity: false,
  goal: 'maintain',
  goalAdjustmentPct: 0,
  proteinGPerKg: 2,
  proteinMinGPerKg: 1.6,
  fatGPerKg: 0.8,
  lunchSharePct: 55,
  shakeEnabled: false,
  shakeMeal: 'snack',
  shakeFoodId: null,
  shakeReplacesMeal: false,
}

function renderForm() {
  render(<ProfileForm userId="u1" profile={profile} onSubmit={vi.fn(async () => null)} proteinFoods={[]} />)
}

const READY = (draft: Profile) => targetFor(draft, [MEASUREMENT], new Date(2026, 10, 1))
const MEASUREMENT: Measurement = {
  id: 'm1', userId: 'u1', measuredOn: '2026-11-01', source: 'tanita', weightKg: 82, bodyFatPct: 18, muscleMassKg: null, boneMassKg: null,
  waterPct: null, visceralFat: null, deviceBmrKcal: null, waistCm: null, hipCm: null, chestCm: null, bicepsRightCm: null, bicepsLeftCm: null,
  quadRightCm: null, quadLeftCm: null, gluteCm: null, notes: null,
}

describe('ProfileForm: modo y sexo (#72)', () => {
  const save = () => userEvent.click(screen.getByRole('button', { name: 'Guardar' }))
  const saveNew = () => userEvent.click(screen.getByRole('button', { name: 'Guardar perfil' }))
  const openGoal = () => userEvent.click(screen.getByRole('button', { name: /^Objetivo/ }))

  it('un perfil nuevo no trae sexo y no se guarda sin elegirlo', async () => {
    const user = userEvent.setup()
    const onSubmit = vi.fn(async () => null)
    render(<ProfileForm userId="u1" profile={null} onSubmit={onSubmit} proteinFoods={[]} statusFor={READY} />)
    expect(screen.getByRole('button', { name: 'Mujer' })).toHaveAttribute('aria-pressed', 'false')
    await user.type(screen.getByLabelText('Nacimiento'), '1996-05-10')
    await user.type(screen.getByLabelText('Altura (cm)'), '178')
    await saveNew()

    expect(onSubmit).not.toHaveBeenCalled()
    expect(screen.getByText('Falta elegir el sexo.')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Hombre' }))
    await user.click(screen.getByRole('button', { name: 'Perder grasa' }))
    await saveNew()
    expect(onSubmit).toHaveBeenCalledWith(
      expect.objectContaining({ sex: 'male', targetMode: 'recommended', goalAdjustmentPct: -20, proteinGPerKg: 1.8, fatGPerKg: 0.82 }),
    )
  })

  it('pasar a Manual congela los valores vigentes', async () => {
    const user = userEvent.setup()
    render(<ProfileForm userId="u1" profile={{ ...profile, goal: 'lose_fat', heightCm: 178, birthDate: '1996-05-10', targetMode: 'recommended' }} onSubmit={vi.fn(async () => null)} proteinFoods={[]} statusFor={READY} />)
    await openGoal()
    await user.click(screen.getByRole('button', { name: 'Manual' }))

    expect(screen.getByLabelText('Ajuste (%)')).toHaveValue('-20')
    expect(screen.getByLabelText('Proteína (g/kg)')).toHaveValue('1,8')
    expect(screen.getByLabelText('Grasa (g/kg)')).toHaveValue('0,82')
  })

  it('en Manual por debajo del basal pide confirmación y luego deja guardar', async () => {
    const user = userEvent.setup()
    const onSubmit = vi.fn(async () => null)
    render(<ProfileForm userId="u1" profile={{ ...profile, goalAdjustmentPct: -35 }} onSubmit={onSubmit} proteinFoods={[]} statusFor={READY} />)
    await openGoal()
    await save()
    expect(onSubmit).not.toHaveBeenCalled()
    await user.click(screen.getByRole('button', { name: 'Cancelar' }))
    expect(screen.queryByRole('group', { name: 'Confirmar objetivo por debajo del basal' })).not.toBeInTheDocument()

    await save()
    await user.click(screen.getByRole('button', { name: 'Guardar igualmente' }))
    expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({ goalAdjustmentPct: -35 }))
  })
})

describe('ProfileForm: aviso de basal desde otro grupo (#186)', () => {
  const low = { ...profile, goalAdjustmentPct: -35 }

  it('no pregunta si el cambio no mueve el objetivo y sí si lo mueve', async () => {
    const user = userEvent.setup()
    const onSubmit = vi.fn(async () => null)
    render(<ProfileForm userId="u1" profile={low} onSubmit={onSubmit} proteinFoods={[]} statusFor={READY} />)

    await user.click(screen.getByRole('button', { name: /^Comidas y batido/ }))
    await user.click(screen.getByRole('button', { name: 'Guardar' }))
    expect(onSubmit).toHaveBeenCalledTimes(1)

    await user.click(screen.getByRole('button', { name: /^Actividad/ }))
    await user.selectOptions(screen.getByLabelText('Actividad'), 'sedentary')
    await user.click(screen.getByRole('button', { name: 'Guardar' }))
    expect(screen.getByRole('group', { name: 'Confirmar objetivo por debajo del basal' })).toBeInTheDocument()
    expect(onSubmit).toHaveBeenCalledTimes(1)
  })
})

describe('ProfileForm', () => {
  it('quita «Guardado» al abrir otro grupo', async () => {
    const user = userEvent.setup()
    renderForm()
    await user.click(screen.getByRole('button', { name: /^Datos personales/ }))
    await user.click(screen.getByRole('button', { name: 'Guardar' }))
    expect(await screen.findByRole('status')).toHaveTextContent('Guardado')

    await user.click(screen.getByRole('button', { name: /^Objetivo/ }))

    expect(screen.queryByRole('status')).not.toBeInTheDocument()
  })
})
