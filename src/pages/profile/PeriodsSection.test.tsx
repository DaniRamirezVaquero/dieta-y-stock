import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Profile } from '@/lib/profiles'
import type { TargetPeriod } from '@/lib/targetPeriods'
import { PeriodsSection } from './PeriodsSection'

const mocks = vi.hoisted(() => ({ save: vi.fn(), remove: vi.fn() }))
vi.mock('@/lib/supabase', () => ({ supabase: {} }))
vi.mock('@/lib/dates', async (original) => ({ ...(await original<object>()), todayISO: () => '2026-12-25' }))
vi.mock('@/lib/targetPeriods', async (original) => ({
  ...(await original<object>()),
  saveTargetPeriod: mocks.save,
  deleteTargetPeriod: mocks.remove,
}))

const profile: Profile = {
  userId: 'u1',
  sex: 'male',
  birthDate: '1992-04-12',
  heightCm: 178,
  activityLevel: 'moderate',
  useHealthActivity: false,
  goal: 'lose_fat',
  goalAdjustmentPct: -10,
  proteinGPerKg: 2,
  proteinMinGPerKg: 1.6,
  fatGPerKg: 0.8,
  lunchSharePct: 55,
  shakeEnabled: false,
  shakeMeal: 'snack',
  shakeFoodId: null,
  shakeReplacesMeal: false,
}
const measurements = [
  { id: 'm', userId: 'u1', measuredOn: '2026-12-24', source: 'tanita', weightKg: 83, bodyFatPct: 21 },
] as never

const navidad: TargetPeriod = {
  id: 'p1', userId: 'u1', name: 'Navidad conservadora', startsOn: '2026-12-20', endsOn: '2027-01-04',
  goalAdjustmentPct: -25, proteinGPerKg: null, fatGPerKg: null,
}
const enero: TargetPeriod = { ...navidad, id: 'p2', name: 'Limpieza de enero', startsOn: '2027-01-11', endsOn: '2027-01-17', goalAdjustmentPct: -30 }
const vieja: TargetPeriod = { ...navidad, id: 'p3', name: 'Octubre', startsOn: '2026-10-01', endsOn: '2026-10-10' }

function setup(periods: TargetPeriod[], canEdit = true) {
  const onChange = vi.fn()
  render(
    <PeriodsSection
      householdId="h1"
      userId="u1"
      canEdit={canEdit}
      periods={periods}
      profile={profile}
      measurements={measurements}
      activity={[]}
      onChange={onChange}
    />,
  )
  return onChange
}

beforeEach(() => vi.resetAllMocks())

describe('PeriodsSection', () => {
  it('muestra activa, próxima y pasadas plegadas, y el ajuste del perfil', () => {
    setup([vieja, navidad, enero])
    expect(screen.getByText('Navidad conservadora')).toBeInTheDocument()
    expect(screen.getByText('Activa')).toBeInTheDocument()
    expect(screen.getByText('Próxima')).toBeInTheDocument()
    expect(screen.getByText(/Hasta el 4 ene 2027 · −25 %/)).toBeInTheDocument()
    expect(screen.getByText('Pasadas (1)')).toBeInTheDocument()
    expect(screen.getByText(/Fuera de las etapas vale tu perfil \(−10 %\)/)).toBeInTheDocument()
  })

  it('sin etapas explica qué son y, sin permiso, no pinta nada', () => {
    setup([])
    expect(screen.getByText(/Una etapa cambia tu ajuste/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '+ Nueva etapa' })).toBeInTheDocument()
  })

  it('quien no puede editar ve la lista sin botones', () => {
    setup([navidad], false)
    expect(screen.getByText('Navidad conservadora')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: '+ Nueva etapa' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Editar la etapa/ })).not.toBeInTheDocument()
  })

  it('sin permiso y sin etapas no sale la sección', () => {
    setup([], false)
    expect(screen.queryByText('Etapas')).not.toBeInTheDocument()
  })

  it('crea una etapa con vista previa y la devuelve ordenada', async () => {
    const user = userEvent.setup()
    mocks.save.mockResolvedValue({ data: enero, error: null })
    const onChange = setup([navidad])
    await user.click(screen.getByRole('button', { name: '+ Nueva etapa' }))
    await user.type(screen.getByLabelText('Nombre'), 'Limpieza de enero')
    await user.type(screen.getByLabelText('Ajuste de kcal (%)'), '-30')
    expect(screen.getByRole('status')).toHaveTextContent(/kcal · P \d+ g · G \d+ g · H \d+ g/)
    await user.click(screen.getByRole('button', { name: 'Guardar etapa' }))
    expect(mocks.save).toHaveBeenCalledTimes(1)
    expect(mocks.save.mock.calls[0][2]).toMatchObject({ name: 'Limpieza de enero', goalAdjustmentPct: -30, endsOn: null })
    const update = onChange.mock.calls[0][0] as (c: TargetPeriod[]) => TargetPeriod[]
    expect(update([navidad]).map((p) => p.id)).toEqual(['p1', 'p2'])
  })

  it('enseña el error del solape y se queda en el formulario', async () => {
    const user = userEvent.setup()
    mocks.save.mockResolvedValue({ data: null, error: { message: 'Se solapa con «Navidad conservadora». Ajusta las fechas de una de las dos.' } })
    setup([navidad])
    await user.click(screen.getByRole('button', { name: '+ Nueva etapa' }))
    await user.type(screen.getByLabelText('Nombre'), 'X')
    await user.type(screen.getByLabelText('Ajuste de kcal (%)'), '-20')
    await user.click(screen.getByRole('button', { name: 'Guardar etapa' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Se solapa con «Navidad conservadora»')
    expect(screen.getByRole('button', { name: 'Guardar etapa' })).toBeInTheDocument()
  })

  it('borra con confirmación que avisa de que esos días vuelven al perfil', async () => {
    const user = userEvent.setup()
    mocks.remove.mockResolvedValue({ data: 'p1', error: null })
    const onChange = setup([navidad])
    await user.click(screen.getByRole('button', { name: 'Editar la etapa Navidad conservadora' }))
    await user.click(screen.getByRole('button', { name: 'Borrar etapa' }))
    expect(mocks.remove).not.toHaveBeenCalled()
    expect(screen.getByText(/vuelven al objetivo de tu perfil/)).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Pulsa otra vez para borrar' }))
    expect(mocks.remove).toHaveBeenCalledWith('h1', 'p1')
    const update = onChange.mock.calls[0][0] as (c: TargetPeriod[]) => TargetPeriod[]
    expect(update([navidad])).toEqual([])
  })

  it('no enseña vista previa con un ajuste fuera de rango (#331)', async () => {
    const user = userEvent.setup()
    setup([])
    await user.click(screen.getByRole('button', { name: '+ Nueva etapa' }))
    await user.type(screen.getByLabelText('Ajuste de kcal (%)'), '300')
    expect(screen.queryByText('Con tus datos de hoy saldría')).not.toBeInTheDocument()
  })

  it('avisa en la vista previa si la etapa queda bajo el basal (#331)', async () => {
    const user = userEvent.setup()
    setup([])
    await user.click(screen.getByRole('button', { name: '+ Nueva etapa' }))
    await user.type(screen.getByLabelText('Ajuste de kcal (%)'), '-40')
    expect(screen.getByRole('status')).toHaveTextContent(/Por debajo de tu basal: \d[\d.]* kcal menos/)
  })
})
