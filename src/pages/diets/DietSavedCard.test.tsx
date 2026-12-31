import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { DietSummary } from '@/lib/diets'
import { DANIEL_PROFILE, LAURA_PROFILE, dayData } from '@/test/dayData'
import { DietSavedCard } from './DietSavedCard'

const mocks = vi.hoisted(() => ({ fetchMembers: vi.fn(), fetchProfiles: vi.fn(), fetchMeasurements: vi.fn() }))

vi.mock('@/lib/supabase', () => ({ supabase: {} }))
vi.mock('@/lib/household', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/household')>()),
  fetchMembers: mocks.fetchMembers,
}))
vi.mock('@/lib/profiles', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/profiles')>()),
  fetchProfiles: mocks.fetchProfiles,
  fetchMeasurements: mocks.fetchMeasurements,
}))

const diet = (startsOn: string): DietSummary => ({
  id: 'd1',
  name: 'Dieta de enero',
  startsOn,
  firstMeal: 'lunch',
  rotationWeeks: 2,
  weekShifts: [],
})

const house = dayData({ profiles: [DANIEL_PROFILE, LAURA_PROFILE] })

function setup(startsOn: string, userId = 'u1', diets: DietSummary[] | null = [diet(startsOn)]) {
  render(
    <MemoryRouter>
      <DietSavedCard householdId="h1" userId={userId} diet={diet(startsOn)} diets={diets} />
    </MemoryRouter>,
  )
}

const href = (name: string) => screen.getByRole('link', { name }).getAttribute('href')

describe('DietSavedCard', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-12-26T10:00:00'))
    mocks.fetchMembers.mockResolvedValue({ data: house.members, error: null })
    mocks.fetchProfiles.mockResolvedValue({ data: house.profiles, error: null })
    mocks.fetchMeasurements.mockResolvedValue({ data: house.measurements, error: null })
  })
  afterEach(() => vi.useRealTimers())

  it('dieta ya empezada: compra calculada y los tres caminos', async () => {
    setup('2026-12-21')

    expect(await screen.findByText('La compra ya está calculada.')).toBeInTheDocument()
    expect(screen.getByRole('status')).toHaveTextContent('Dieta guardada')
    expect(href('Ver la compra')).toBe('/compra?semana=2026-12-21&alcance=dieta')
    expect(href('Apuntar medidas')).toBe('/mas/progreso?persona=u1')
    expect(href('Elegir opciones')).toBe('/mas/dietas/d1/opciones')
    expect(screen.queryByText(/no tiene medidas/)).not.toBeInTheDocument()
  })

  it('dieta que empieza más adelante: dice de qué días es la compra y abre esa semana', async () => {
    setup('2027-01-04')

    expect(
      await screen.findByText(
        'Empieza el lunes 4 ene. La compra del 4 al 17 ene ya está calculada con lo que hay hoy en casa, y se irá ajustando.',
      ),
    ).toBeInTheDocument()
    expect(href('Ver la compra')).toBe('/compra?semana=2027-01-04&alcance=dieta')
  })

  it('si el rango cambia de mes, los dos días llevan su mes', async () => {
    setup('2027-01-25')

    expect(await screen.findByText(/La compra del 25 ene al 7 feb /)).toBeInTheDocument()
  })

  it('sin medidas de alguien: lo dice y «Apuntar medidas» lleva a las suyas', async () => {
    mocks.fetchMeasurements.mockResolvedValue({ data: house.measurements.filter((m) => m.userId !== 'u2'), error: null })
    setup('2026-12-21')

    const name = house.members[1].displayName
    expect(await screen.findByText(`La compra está calculada, menos lo de ${name}.`)).toBeInTheDocument()
    expect(screen.getByText(`${name} no tiene medidas`)).toBeInTheDocument()
    expect(screen.getByText('Sus raciones principales no están en la compra hasta que las apuntéis.')).toBeInTheDocument()
    expect(href('Apuntar medidas')).toBe('/mas/progreso?persona=u2')
  })

  it('a quien no comparte su progreso no se le apuntan medidas (#339)', async () => {
    mocks.fetchMembers.mockResolvedValue({ data: house.members.map((m) => (m.userId === 'u2' ? { ...m, sharesProgress: false } : m)), error: null })
    mocks.fetchMeasurements.mockResolvedValue({ data: house.measurements.filter((m) => m.userId !== 'u2'), error: null })
    setup('2026-12-21')

    expect(await screen.findByText('Sus raciones principales no están en la compra hasta que las apunte.')).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Apuntar medidas' })).not.toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Elegir opciones' })).toBeInTheDocument()
  })

  it('sin perfil ni medidas de nadie, en una dieta futura: los nombra y lleva al perfil de quien mira', async () => {
    mocks.fetchProfiles.mockResolvedValue({ data: [], error: null })
    setup('2027-01-04')

    const [a, b] = house.members.map((member) => member.displayName)
    expect(
      await screen.findByText(
        `Empieza el lunes 4 ene. La compra del 4 al 17 ene está calculada con lo que hay hoy en casa, menos lo de ${a} y ${b}, y se irá ajustando.`,
      ),
    ).toBeInTheDocument()
    expect(screen.getByText(`${a} y ${b} no tienen medidas`)).toBeInTheDocument()
    expect(href('Apuntar medidas')).toBe('/mas/perfil/u1')
  })

  it('si no se puede leer la casa, no acusa a nadie', async () => {
    mocks.fetchMembers.mockResolvedValue({ data: null, error: { message: 'boom' } })
    setup('2026-12-21')

    expect(await screen.findByText('La compra ya está calculada.')).toBeInTheDocument()
  })

  it('mientras carga enseña su esqueleto', () => {
    setup('2026-12-21', 'u1', null)

    expect(screen.getByRole('status')).toHaveAttribute('aria-label', 'Cargando…')
  })
})
