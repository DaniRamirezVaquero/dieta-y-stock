import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { addDays, formatDayInline, todayISO } from '@/lib/dates'
import type { Measurement } from '@/lib/profiles'
import { loadReviewDraft, saveReviewDraft } from '@/lib/reviewDraft'
import { ReviewPage } from './ReviewPage'

const mocks = vi.hoisted(() => ({
  useAuth: vi.fn(),
  fetchMembers: vi.fn(),
  fetchProfiles: vi.fn(),
  fetchMeasurements: vi.fn(),
  fetchDailyActivity: vi.fn(),
  saveMeasurement: vi.fn(),
  saveNextReview: vi.fn(),
  savePhoto: vi.fn(),
  linkDayPhotos: vi.fn(),
  compressImage: vi.fn(),
  fetchProgressReviews: vi.fn(),
}))

vi.mock('@/lib/supabase', () => ({ supabase: {} }))
vi.mock('@/lib/targetPeriods', async (original) => ({ ...(await original<object>()), fetchTargetPeriods: async () => ({ data: [], error: null }) }))
vi.mock('@/auth/useAuth', () => ({ useAuth: mocks.useAuth }))
vi.mock('@/lib/activity', async (original) => ({ ...(await original<object>()), fetchDailyActivity: mocks.fetchDailyActivity }))
vi.mock('@/lib/household', async (original) => ({ ...(await original<object>()), fetchMembers: mocks.fetchMembers }))
vi.mock('@/lib/profiles', async (original) => ({
  ...(await original<object>()),
  fetchProfiles: mocks.fetchProfiles,
  fetchMeasurements: mocks.fetchMeasurements,
  saveMeasurement: mocks.saveMeasurement,
  saveNextReview: mocks.saveNextReview,
}))
vi.mock('@/lib/progressPhotosData', async (original) => ({ ...(await original<object>()), savePhoto: mocks.savePhoto, linkDayPhotos: mocks.linkDayPhotos }))
vi.mock('@/lib/progressReviews', async (original) => ({ ...(await original<object>()), fetchProgressReviews: mocks.fetchProgressReviews }))
vi.mock('@/lib/imageCompress', () => ({ compressImage: mocks.compressImage }))

const TODAY = todayISO()
const SAVED = { id: 'new', userId: 'u1', measuredOn: TODAY, source: 'tanita', weightKg: 77.6 } as Measurement

function setup(route = '/mas/progreso/revision') {
  mocks.useAuth.mockReturnValue({
    status: 'signedIn',
    session: { user: { id: 'u1' } },
    membership: { householdId: 'h1', householdName: 'Casa', role: 'admin', displayName: 'x' },
  })
  const router = createMemoryRouter(
    [
      { path: '/mas/progreso', element: <p>Pantalla Progreso</p> },
      { path: '/mas/progreso/como-ha-ido', element: <p>Pantalla Cómo ha ido</p> },
      { path: '/mas/progreso/revision', element: <ReviewPage /> },
    ],
    { initialEntries: [route] },
  )
  render(<RouterProvider router={router} />)
  return router
}

describe('ReviewPage', () => {
  beforeEach(() => {
    Object.values(mocks).forEach((mock) => mock.mockReset())
    localStorage.clear()
    mocks.fetchProgressReviews.mockResolvedValue({ data: [], error: null })
    mocks.fetchMembers.mockResolvedValue({ data: [{ userId: 'u1', role: 'admin', displayName: 'Daniel', color: 'p1' }, { userId: 'u2', role: 'viewer', displayName: 'Ana', color: 'p2' }], error: null })
    mocks.fetchProfiles.mockResolvedValue({ data: [], error: null })
    mocks.fetchMeasurements.mockResolvedValue({ data: [], error: null })
    mocks.fetchDailyActivity.mockResolvedValue({ data: [], error: null })
    mocks.saveMeasurement.mockResolvedValue({ data: SAVED, error: null })
    mocks.saveNextReview.mockResolvedValue({ data: null, error: null })
    mocks.savePhoto.mockResolvedValue({ data: { id: 'p1' }, error: null })
    mocks.linkDayPhotos.mockResolvedValue({ data: 'new', error: null })
    mocks.compressImage.mockResolvedValue(new Blob(['x'], { type: 'image/jpeg' }))
  })

  async function skipEverything() {
    await userEvent.click(await screen.findByRole('button', { name: 'Saltar' }))
    await userEvent.click(screen.getByRole('button', { name: 'Saltar' }))
    await userEvent.click(await screen.findByRole('button', { name: 'Saltar esta foto' }))
    await userEvent.click(screen.getByRole('button', { name: 'Saltar esta foto' }))
    await userEvent.click(screen.getByRole('button', { name: 'Saltar y terminar' }))
  }

  const withProfile = (nextReviewOn: string | null) => mocks.fetchProfiles.mockResolvedValue({ data: [{ userId: 'u1', nextReviewOn }], error: null })
  const MOVE = `Pasar al ${formatDayInline(addDays(TODAY, 14))}`

  it('saltarlo todo pregunta por la fecha; dejarla pendiente no guarda nada y vuelve a Progreso', async () => {
    withProfile(TODAY)
    const router = setup()
    await skipEverything()

    expect(screen.getByRole('heading', { name: 'No has apuntado nada' })).toBeInTheDocument()
    expect(screen.queryByLabelText('Próxima revisión')).not.toBeInTheDocument()
    expect(screen.queryByText('Te queda la segunda parte')).not.toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Dejarla pendiente' }))

    await waitFor(() => expect(router.state.location.pathname).toBe('/mas/progreso'))
    expect(mocks.saveMeasurement).not.toHaveBeenCalled()
    expect(mocks.savePhoto).not.toHaveBeenCalled()
    expect(mocks.saveNextReview).not.toHaveBeenCalled()
    expect(loadReviewDraft('u1', TODAY)).toBeNull()
  })

  it('pasar a la siguiente guarda hoy + 14 y vuelve a Progreso', async () => {
    withProfile(addDays(TODAY, 3))
    const router = setup()
    await skipEverything()

    await userEvent.click(screen.getByRole('button', { name: MOVE }))

    await waitFor(() => expect(router.state.location.pathname).toBe('/mas/progreso'))
    expect(mocks.saveNextReview).toHaveBeenCalledWith('h1', 'u1', addDays(TODAY, 14))
  })

  it('si falla al pasar la fecha, lo dice y no sale', async () => {
    withProfile(TODAY)
    mocks.saveNextReview.mockResolvedValue({ data: null, error: { message: 'No se ha podido guardar.' } })
    const router = setup()
    await skipEverything()

    await userEvent.click(screen.getByRole('button', { name: MOVE }))

    expect(await screen.findByRole('alert')).toHaveTextContent('No se ha podido guardar.')
    expect(router.state.location.pathname).toBe('/mas/progreso/revision')
  })

  it('«Siguiente» con todo vacío da la misma pantalla', async () => {
    withProfile(TODAY)
    setup()

    await userEvent.click(await screen.findByRole('button', { name: 'Siguiente' }))
    await userEvent.click(screen.getByRole('button', { name: 'Siguiente' }))
    await userEvent.click(await screen.findByRole('button', { name: 'Saltar esta foto' }))
    await userEvent.click(screen.getByRole('button', { name: 'Saltar esta foto' }))
    await userEvent.click(screen.getByRole('button', { name: 'Saltar y terminar' }))

    expect(screen.getByRole('heading', { name: 'No has apuntado nada' })).toBeInTheDocument()
    expect(mocks.saveMeasurement).not.toHaveBeenCalled()
  })

  it('con solo una foto, la pantalla y la fecha son las de siempre', async () => {
    withProfile(TODAY)
    const router = setup()

    await userEvent.click(await screen.findByRole('button', { name: 'Saltar' }))
    await userEvent.click(screen.getByRole('button', { name: 'Saltar' }))
    await userEvent.upload(await screen.findByLabelText('Foto de frente'), new File(['x'], 'frente.png', { type: 'image/png' }))
    await userEvent.click(await screen.findByRole('button', { name: 'Saltar esta foto' }))
    await userEvent.click(screen.getByRole('button', { name: 'Saltar y terminar' }))
    expect(screen.queryByRole('heading', { name: 'No has apuntado nada' })).not.toBeInTheDocument()
    expect(screen.getByLabelText('Próxima revisión')).toHaveValue(addDays(TODAY, 14))
    await userEvent.click(screen.getByRole('button', { name: 'Ahora no' }))

    await waitFor(() => expect(router.state.location.pathname).toBe('/mas/progreso'))
    expect(mocks.saveNextReview).toHaveBeenCalledWith('h1', 'u1', addDays(TODAY, 14))
  })

  it('Tanita y perímetros se guardan en una sola medida y las fotos se vinculan a ella', async () => {
    setup()

    await userEvent.type(await screen.findByLabelText('Peso (kg)'), '77,6')
    await userEvent.type(screen.getByLabelText('% graso'), '17')
    await userEvent.click(screen.getByRole('button', { name: 'Siguiente' }))
    await userEvent.type(screen.getByLabelText('Pecho (cm)'), '104')
    await userEvent.click(screen.getByRole('button', { name: 'Siguiente' }))

    expect(mocks.saveMeasurement).toHaveBeenCalledTimes(1)
    expect(mocks.saveMeasurement.mock.calls[0][2]).toMatchObject({ measuredOn: TODAY, source: 'tanita', weightKg: 77.6, bodyFatPct: 17, chestCm: 104, waistCm: null })
    expect(await screen.findByRole('heading', { name: 'Revisión · Fotos' })).toBeInTheDocument()

    await userEvent.upload(screen.getByLabelText('Foto de frente'), new File(['x'], 'frente.png', { type: 'image/png' }))
    await waitFor(() => expect(mocks.savePhoto).toHaveBeenCalledWith('h1', 'u1', TODAY, 'front', expect.any(Blob), 'new'))
    expect(mocks.compressImage).toHaveBeenCalled()
    // Pasa sola a la siguiente postura.
    expect(await screen.findByRole('button', { name: 'Hacer foto de perfil' })).toBeInTheDocument()
  })

  it('sin medidas de hoy, la foto queda sin vincular y el resumen no dice otra cosa', async () => {
    setup()

    await userEvent.click(await screen.findByRole('button', { name: 'Saltar' }))
    await userEvent.click(screen.getByRole('button', { name: 'Saltar' }))
    expect(await screen.findByText(/Sin medidas de hoy, se guardan sin vincular/)).toBeInTheDocument()
    await userEvent.upload(screen.getByLabelText('Foto de frente'), new File(['x'], 'frente.png', { type: 'image/png' }))
    await waitFor(() => expect(mocks.savePhoto).toHaveBeenCalledWith('h1', 'u1', TODAY, 'front', expect.any(Blob), null))
    await userEvent.click(await screen.findByRole('button', { name: 'Saltar esta foto' }))
    await userEvent.click(screen.getByRole('button', { name: 'Saltar y terminar' }))

    expect(screen.getByText('1 de 3 fotos, sin vincular a unas medidas')).toBeInTheDocument()
    expect(screen.queryByText(/a las medidas de hoy/)).not.toBeInTheDocument()
  })

  it('si las medidas se apuntan después de la foto (volviendo atrás), se vinculan entonces', async () => {
    setup()

    await userEvent.click(await screen.findByRole('button', { name: 'Saltar' }))
    await userEvent.click(screen.getByRole('button', { name: 'Saltar' }))
    await userEvent.upload(await screen.findByLabelText('Foto de frente'), new File(['x'], 'frente.png', { type: 'image/png' }))
    await screen.findByRole('button', { name: 'Hacer foto de perfil' })
    expect(mocks.linkDayPhotos).not.toHaveBeenCalled()

    await userEvent.click(screen.getByRole('button', { name: 'Volver a Perímetros' }))
    await userEvent.click(screen.getByRole('button', { name: 'Volver a Báscula' }))
    await userEvent.type(screen.getByLabelText('Peso (kg)'), '77,6')
    await userEvent.click(screen.getByRole('button', { name: 'Siguiente' }))
    await userEvent.click(screen.getByRole('button', { name: 'Siguiente' }))

    await waitFor(() => expect(mocks.linkDayPhotos).toHaveBeenCalledWith('h1', 'u1', TODAY, 'new'))
    expect(await screen.findByText(/Se vinculan a las medidas de hoy/)).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Saltar esta foto' }))
    await userEvent.click(screen.getByRole('button', { name: 'Saltar y terminar' }))
    expect(screen.getByText('1 de 3 fotos, vinculadas a las medidas de hoy')).toBeInTheDocument()
  })

  it('perímetros sin ningún peso ese día piden el peso y no guardan hasta tenerlo', async () => {
    setup()

    await userEvent.click(await screen.findByRole('button', { name: 'Saltar' }))
    await userEvent.type(screen.getByLabelText('Cintura (cm)'), '83,6')
    await userEvent.click(screen.getByRole('button', { name: 'Siguiente' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('apunta también tu peso de hoy')
    expect(mocks.saveMeasurement).not.toHaveBeenCalled()
    await userEvent.type(screen.getByLabelText('Peso de hoy (kg)'), '77,8')
    await userEvent.click(screen.getByRole('button', { name: 'Siguiente' }))
    expect(mocks.saveMeasurement.mock.calls[0][2]).toMatchObject({ weightKg: 77.8, waistCm: 83.6, source: 'manual' })
  })

  it('la marca de visita del paso 1 se guarda con la medida', async () => {
    setup()

    await userEvent.click(await screen.findByRole('checkbox', { name: 'Visita con el nutricionista' }))
    await userEvent.type(screen.getByLabelText('Peso (kg)'), '77,6')
    await userEvent.click(screen.getByRole('button', { name: 'Siguiente' }))
    await userEvent.click(screen.getByRole('button', { name: 'Siguiente' }))

    expect(mocks.saveMeasurement.mock.calls[0][2]).toMatchObject({ weightKg: 77.6, visit: true })
  })

  it('saltar el paso 1 no marca la visita', async () => {
    setup()

    await userEvent.click(await screen.findByRole('checkbox', { name: 'Visita con el nutricionista' }))
    await userEvent.click(screen.getByRole('button', { name: 'Saltar' }))
    await userEvent.click(screen.getByRole('button', { name: 'Saltar' }))

    expect(await screen.findByRole('heading', { name: 'Revisión · Fotos' })).toBeInTheDocument()
    expect(mocks.saveMeasurement).not.toHaveBeenCalled()
  })

  it('la casilla parte marcada si la medida de hoy ya la tenía, y desmarcarla la quita', async () => {
    mocks.fetchMeasurements.mockResolvedValue({ data: [{ ...SAVED, id: 'm1', visit: true, bodyFatPct: null }], error: null })
    setup()

    const box = await screen.findByRole('checkbox', { name: 'Visita con el nutricionista' })
    expect(box).toBeChecked()
    await userEvent.click(box)
    await userEvent.click(screen.getByRole('button', { name: 'Siguiente' }))
    await userEvent.click(screen.getByRole('button', { name: 'Siguiente' }))

    expect(mocks.saveMeasurement.mock.calls[0][2]).toMatchObject({ weightKg: 77.6, visit: false })
  })

  it('visita sin medida: pide el peso y un segundo «Saltar» sigue sin guardar', async () => {
    setup()

    await userEvent.click(await screen.findByRole('checkbox', { name: 'Visita con el nutricionista' }))
    await userEvent.click(screen.getByRole('button', { name: 'Siguiente' }))
    await userEvent.click(screen.getByRole('button', { name: 'Saltar' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('apunta también tu peso de hoy')
    await userEvent.click(screen.getByRole('button', { name: 'Saltar' }))

    expect(await screen.findByRole('heading', { name: 'Revisión · Fotos' })).toBeInTheDocument()
    expect(mocks.saveMeasurement).not.toHaveBeenCalled()
  })

  it('una cifra que no es un número no guarda', async () => {
    setup()

    await userEvent.click(await screen.findByRole('button', { name: 'Saltar' }))
    await userEvent.type(screen.getByLabelText('Cintura (cm)'), 'abc')
    await userEvent.click(screen.getByRole('button', { name: 'Siguiente' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('no es un número')
    expect(mocks.saveMeasurement).not.toHaveBeenCalled()
  })

  it('una cifra fuera de rango se avisa en el paso de la báscula y no avanza', async () => {
    setup()

    await userEvent.type(await screen.findByLabelText('Peso (kg)'), '785')
    await userEvent.click(screen.getByRole('button', { name: 'Siguiente' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('¿Querías decir 78,5?')
    expect(screen.getByRole('heading', { name: 'Revisión · Báscula' })).toBeInTheDocument()
  })

  it('la flecha vuelve al paso anterior sin perder lo escrito', async () => {
    setup()

    await userEvent.type(await screen.findByLabelText('Peso (kg)'), '77,6')
    await userEvent.click(screen.getByRole('button', { name: 'Siguiente' }))
    await userEvent.click(screen.getByRole('button', { name: 'Volver a Báscula' }))

    expect(screen.getByLabelText('Peso (kg)')).toHaveValue('77,6')
  })

  it('al volver atrás, lo que se borra deja de estar guardado', async () => {
    setup()

    await userEvent.type(await screen.findByLabelText('Peso (kg)'), '77,6')
    await userEvent.click(screen.getByRole('button', { name: 'Siguiente' }))
    await userEvent.type(screen.getByLabelText('Cintura (cm)'), '90')
    await userEvent.click(screen.getByRole('button', { name: 'Siguiente' }))
    await userEvent.click(await screen.findByRole('button', { name: 'Volver a Perímetros' }))
    await userEvent.clear(screen.getByLabelText('Cintura (cm)'))
    await userEvent.click(screen.getByRole('button', { name: 'Siguiente' }))

    expect(mocks.saveMeasurement.mock.calls[1][2]).toMatchObject({ weightKg: 77.6, waistCm: null })
    expect(mocks.saveMeasurement.mock.calls[1][4]).toBe('new')
  })

  it('salir a medias pregunta antes y deja un borrador', async () => {
    const router = setup()

    await userEvent.type(await screen.findByLabelText('Peso (kg)'), '77,6')
    await userEvent.click(screen.getByRole('link', { name: 'Salir de la revisión' }))

    expect(await screen.findByText('¿Salir de la revisión?')).toBeInTheDocument()
    expect(router.state.location.pathname).toBe('/mas/progreso/revision')
    await userEvent.click(screen.getByRole('button', { name: 'Salir' }))
    expect(loadReviewDraft('u1', TODAY)).toMatchObject({ step: 'tanita', tanita: { weight: '77,6' } })
  })

  it('con un borrador de hoy sigue donde se dejó', async () => {
    saveReviewDraft('u1', TODAY, {
      step: 'girths',
      tanita: { weight: '77,6', bodyFat: '', muscle: '', water: '', visceral: '', bone: '' },
      girths: { waistCm: '90', hipCm: '', chestCm: '', gluteCm: '', bicepsRightCm: '', bicepsLeftCm: '', quadRightCm: '', quadLeftCm: '' },
      extraWeight: '',
      needsWeight: false,
      visit: false,
      device: 'tanita',
      savedId: null,
      baseline: null,
      photos: [],
      nextOn: addDays(TODAY, 14),
    })
    setup()

    expect(await screen.findByLabelText('Cintura (cm)')).toHaveValue('90')
  })

  it('al acabar, «Ver cómo ha ido» guarda la fecha, borra el borrador y abre la segunda parte', async () => {
    const router = setup()

    await userEvent.type(await screen.findByLabelText('Peso (kg)'), '77,6')
    await userEvent.click(screen.getByRole('button', { name: 'Siguiente' }))
    await userEvent.click(screen.getByRole('button', { name: 'Siguiente' }))
    await userEvent.click(await screen.findByRole('button', { name: 'Saltar esta foto' }))
    await userEvent.click(screen.getByRole('button', { name: 'Saltar esta foto' }))
    await userEvent.click(screen.getByRole('button', { name: 'Saltar y terminar' }))
    expect(screen.getByText('Medidas de hoy guardadas')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Ver cómo ha ido' }))

    await waitFor(() => expect(router.state.location.pathname).toBe('/mas/progreso/como-ha-ido'))
    expect(mocks.saveNextReview).toHaveBeenCalledWith('h1', 'u1', addDays(TODAY, 14))
    expect(loadReviewDraft('u1', TODAY)).toBeNull()
  })

  it('la báscula parte de la última usada y la medida se guarda con ella', async () => {
    mocks.fetchMeasurements.mockResolvedValue({ data: [{ ...SAVED, id: 'm0', measuredOn: addDays(TODAY, -14), source: 'renpho' }], error: null })
    setup()

    expect(await screen.findByRole('button', { name: 'RENPHO' })).toHaveAttribute('aria-pressed', 'true')
    await userEvent.type(screen.getByLabelText('Peso (kg)'), '77,6')
    await userEvent.click(screen.getByRole('button', { name: 'Siguiente' }))
    await userEvent.click(screen.getByRole('button', { name: 'Siguiente' }))

    expect(mocks.saveMeasurement.mock.calls[0][2]).toMatchObject({ source: 'renpho', weightKg: 77.6 })
  })

  it('la revisión es de la propia persona: la de otra vuelve a Progreso', async () => {
    const router = setup('/mas/progreso/revision?persona=u2')

    await waitFor(() => expect(router.state.location.pathname).toBe('/mas/progreso'))
  })
})
