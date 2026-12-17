import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import type { Profile } from '@/lib/profiles'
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

describe('ProfileForm', () => {
  it('quita «Perfil guardado.» en cuanto se cambia un campo de texto', async () => {
    const user = userEvent.setup()
    renderForm()
    await user.click(screen.getByRole('button', { name: 'Guardar perfil' }))
    expect(await screen.findByText('Perfil guardado.')).toBeInTheDocument()

    await user.type(screen.getByLabelText('Altura (cm)'), '1')

    expect(screen.queryByText('Perfil guardado.')).not.toBeInTheDocument()
  })

  it('lo quita también al cambiar una opción de un selector de botones', async () => {
    const user = userEvent.setup()
    renderForm()
    await user.click(screen.getByRole('button', { name: 'Guardar perfil' }))
    await screen.findByText('Perfil guardado.')

    await user.click(screen.getByText('Perder grasa'))

    expect(screen.queryByText('Perfil guardado.')).not.toBeInTheDocument()
  })
})
