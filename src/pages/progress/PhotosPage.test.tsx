import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { addDays, todayISO } from '@/lib/dates'
import type { Measurement } from '@/lib/profiles'
import type { ProgressPhoto } from '@/lib/progressPhotos'
import { PhotosPage } from './PhotosPage'

const mocks = vi.hoisted(() => ({
  useAuth: vi.fn(),
  fetchMembers: vi.fn(),
  fetchProfiles: vi.fn(),
  fetchMeasurements: vi.fn(),
  fetchDailyActivity: vi.fn(),
  fetchPhotos: vi.fn(),
  signedUrls: vi.fn(),
  savePhoto: vi.fn(),
  linkPhoto: vi.fn(),
  deletePhoto: vi.fn(),
  compressImage: vi.fn(),
}))

vi.mock('@/lib/supabase', () => ({ supabase: {} }))
vi.mock('@/lib/targetPeriods', async (original) => ({ ...(await original<object>()), fetchTargetPeriods: async () => ({ data: [], error: null }) }))
vi.mock('@/auth/useAuth', () => ({ useAuth: mocks.useAuth }))
vi.mock('@/lib/activity', async (original) => ({ ...(await original<object>()), fetchDailyActivity: mocks.fetchDailyActivity }))
vi.mock('@/lib/household', async (original) => ({ ...(await original<object>()), fetchMembers: mocks.fetchMembers }))
vi.mock('@/lib/profiles', async (original) => ({ ...(await original<object>()), fetchProfiles: mocks.fetchProfiles, fetchMeasurements: mocks.fetchMeasurements }))
vi.mock('@/lib/progressPhotosData', () => ({
  fetchPhotos: mocks.fetchPhotos,
  signedUrls: mocks.signedUrls,
  savePhoto: mocks.savePhoto,
  linkPhoto: mocks.linkPhoto,
  deletePhoto: mocks.deletePhoto,
}))
vi.mock('@/lib/imageCompress', () => ({ compressImage: mocks.compressImage }))

const TODAY = todayISO()
const OLD = addDays(TODAY, -60)
const RECENT = addDays(TODAY, -3)
const measure = (id: string, measuredOn: string, over: Partial<Measurement> = {}): Measurement => ({
  id,
  userId: 'u1',
  measuredOn,
  source: 'tanita',
  weightKg: 79.4,
  bodyFatPct: 18.9,
  muscleMassKg: null,
  boneMassKg: null,
  waterPct: null,
  visceralFat: null,
  deviceBmrKcal: null,
  waistCm: 87.2,
  hipCm: null,
  chestCm: null,
  bicepsRightCm: null,
  bicepsLeftCm: null,
  quadRightCm: null,
  quadLeftCm: null,
  gluteCm: null,
  notes: null,
  ...over,
})
const photo = (id: string, takenOn: string, pose: ProgressPhoto['pose'], measurementId: string | null): ProgressPhoto => ({
  id,
  userId: 'u1',
  takenOn,
  pose,
  storagePath: `h1/u1/${takenOn}/${pose}.jpg`,
  measurementId,
})

function setup(route = '/mas/progreso/fotos') {
  mocks.useAuth.mockReturnValue({
    status: 'signedIn',
    session: { user: { id: 'u1' } },
    membership: { householdId: 'h1', householdName: 'Casa', role: 'admin', displayName: 'x' },
  })
  const router = createMemoryRouter(
    [
      { path: '/mas/progreso', element: <p>Pantalla Progreso</p> },
      { path: '/mas/progreso/fotos', element: <PhotosPage /> },
    ],
    { initialEntries: [route] },
  )
  render(<RouterProvider router={router} />)
}

describe('PhotosPage', () => {
  beforeEach(() => {
    Object.values(mocks).forEach((mock) => mock.mockReset())
    mocks.fetchMembers.mockResolvedValue({ data: [{ userId: 'u1', role: 'admin', displayName: 'Daniel', color: 'p1' }], error: null })
    mocks.fetchProfiles.mockResolvedValue({ data: [], error: null })
    mocks.fetchMeasurements.mockResolvedValue({
      data: [measure('m2', RECENT, { weightKg: 77.9, bodyFatPct: 17.2, waistCm: 84.1 }), measure('m1', OLD)],
      error: null,
    })
    mocks.fetchDailyActivity.mockResolvedValue({ data: [], error: null })
    mocks.fetchPhotos.mockResolvedValue({
      data: [photo('p2', RECENT, 'front', 'm2'), photo('p1', OLD, 'front', 'm1'), photo('p3', RECENT, 'side', 'm2')],
      error: null,
    })
    mocks.signedUrls.mockResolvedValue(new Map())
    mocks.compressImage.mockResolvedValue(new Blob(['x'], { type: 'image/jpeg' }))
  })

  it('compara dos revisiones lado a lado, cada foto con su fecha y sus medidas clave', async () => {
    setup()

    const captions = await screen.findAllByRole('figure')
    expect(screen.getByRole('heading', { name: 'Fotos' })).toBeInTheDocument()
    expect(screen.getByText('Solo las ves tú, y tu nutricionista si le das acceso')).toBeInTheDocument()
    expect(captions).toHaveLength(2)
    // Antes = la anterior; después = la más reciente.
    expect(within(captions[0]).getByText('79,4 kg · 18,9 % · cintura 87,2 cm')).toBeInTheDocument()
    expect(within(captions[1]).getByText('77,9 kg · 17,2 % · cintura 84,1 cm')).toBeInTheDocument()
    const change = screen.getByText('Cambio entre las dos').closest('div') as HTMLElement
    expect(within(change).getByText('−1,5 kg')).toBeInTheDocument()
    expect(within(change).getByText(/−3,1 cm/)).toBeInTheDocument()
  })

  it('«Antes» nunca es posterior a «Después», ni al elegir ni al borrar', async () => {
    const MIDDLE = addDays(TODAY, -30)
    mocks.fetchPhotos.mockResolvedValue({ data: [photo('p2', RECENT, 'front', 'm2'), photo('p4', MIDDLE, 'front', null), photo('p1', OLD, 'front', 'm1')], error: null })
    mocks.deletePhoto.mockResolvedValue({ data: 'p2', error: null })
    setup()
    const expectDays = (before: string, after: string) => {
      expect(screen.getByLabelText('Antes')).toHaveValue(before)
      expect(screen.getByLabelText('Después')).toHaveValue(after)
    }

    await screen.findByLabelText('Antes')
    expectDays(MIDDLE, RECENT)
    // Elegir como «Antes» la más reciente, con «Después» en la del medio, las intercambia.
    await userEvent.selectOptions(screen.getByLabelText('Antes'), OLD)
    await userEvent.selectOptions(screen.getByLabelText('Después'), MIDDLE)
    expectDays(OLD, MIDDLE)
    await userEvent.selectOptions(screen.getByLabelText('Antes'), RECENT)
    expectDays(MIDDLE, RECENT)

    await userEvent.click(screen.getAllByRole('button', { name: /Abrir/ })[1])
    const dialog = await screen.findByRole('dialog')
    await userEvent.click(within(dialog).getByRole('button', { name: 'Borrar foto' }))
    await userEvent.click(within(dialog).getByRole('button', { name: 'Pulsa otra vez para borrar la foto' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    expectDays(OLD, MIDDLE)
  })

  it('entrar con la fecha de la foto más antigua la deja en «Antes»', async () => {
    setup(`/mas/progreso/fotos?fecha=${OLD}`)

    expect(await screen.findByLabelText('Antes')).toHaveValue(OLD)
    expect(screen.getByLabelText('Después')).toHaveValue(RECENT)
  })

  it('cambiar de postura cambia las fotos; sin dos fechas no hay «Antes/Después»', async () => {
    setup()

    await userEvent.click(await screen.findByRole('button', { name: 'Perfil' }))
    expect(screen.getAllByRole('figure')).toHaveLength(1)
    expect(screen.queryByLabelText('Antes')).not.toBeInTheDocument()
    expect(screen.getByText('Para comparar falta una foto de perfil de otro día.')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Espalda' }))
    expect(screen.getByText(/Aún no hay fotos de espalda/)).toBeInTheDocument()
  })

  it('abrir una foto enseña su fecha y las medidas del conjunto vinculado, y borra con doble toque', async () => {
    mocks.deletePhoto.mockResolvedValue({ data: 'p2', error: null })
    setup()

    const open = (await screen.findAllByRole('button', { name: /Abrir/ }))[1]
    await userEvent.click(open)
    const dialog = await screen.findByRole('dialog')
    expect(within(dialog).getByText(/Medidas del/)).toBeInTheDocument()
    await userEvent.click(within(dialog).getByRole('button', { name: 'Borrar foto' }))
    expect(mocks.deletePhoto).not.toHaveBeenCalled()
    await userEvent.click(within(dialog).getByRole('button', { name: 'Pulsa otra vez para borrar la foto' }))
    await waitFor(() => expect(mocks.deletePhoto).toHaveBeenCalledWith(expect.objectContaining({ id: 'p2' })))
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
  })

  it('una foto suelta propone vincularse a las medidas más cercanas', async () => {
    mocks.savePhoto.mockResolvedValue({ data: photo('p9', addDays(TODAY, -2), 'back', null), error: null })
    mocks.linkPhoto.mockResolvedValue({ data: 'm2', error: null })
    setup()

    await userEvent.click(await screen.findByRole('button', { name: 'Añadir una foto suelta' }))
    await userEvent.click(screen.getAllByRole('button', { name: 'Espalda' }).at(-1) as HTMLElement)
    await userEvent.clear(screen.getByLabelText('Fecha'))
    await userEvent.type(screen.getByLabelText('Fecha'), addDays(TODAY, -2))
    await userEvent.upload(screen.getByLabelText('Elegir la foto suelta'), new File(['x'], 'a.png', { type: 'image/png' }))

    await waitFor(() => expect(mocks.savePhoto).toHaveBeenCalledWith('h1', 'u1', addDays(TODAY, -2), 'back', expect.any(Blob), null))
    expect(await screen.findByText(/¿La vinculamos a las medidas del/)).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: /^Vincular al/ }))
    await waitFor(() => expect(mocks.linkPhoto).toHaveBeenCalledWith('p9', 'm2'))
  })

  it.each([
    ['futura', addDays(TODAY, 1), 'La fecha no puede ser futura.'],
    ['anterior a 2000', '1999-12-31', 'La fecha no puede ser anterior al 1 ene 2000.'],
  ])('rechaza una foto suelta con fecha %s y lo explica', async (_, day, message) => {
    setup()

    await userEvent.click(await screen.findByRole('button', { name: 'Añadir una foto suelta' }))
    fireEvent.change(screen.getByLabelText('Fecha'), { target: { value: day } })

    expect(screen.getByRole('alert')).toHaveTextContent(message)
    expect(screen.getByLabelText('Fecha')).toHaveAttribute('aria-invalid', 'true')
    expect(screen.getByRole('button', { name: 'Elegir foto' })).toBeDisabled()
    await userEvent.upload(screen.getByLabelText('Elegir la foto suelta'), new File(['x'], 'a.png', { type: 'image/png' }))
    expect(mocks.savePhoto).not.toHaveBeenCalled()
  })

  it('una foto sin vincular se puede vincular desde su detalle, proponiendo las medidas cercanas', async () => {
    mocks.fetchPhotos.mockResolvedValue({ data: [photo('p2', RECENT, 'front', null)], error: null })
    mocks.linkPhoto.mockResolvedValue({ data: 'm2', error: null })
    setup()

    await userEvent.click(await screen.findByRole('button', { name: /Abrir/ }))
    const dialog = await screen.findByRole('dialog')
    expect(within(dialog).getByText('Sin vincular a unas medidas')).toBeInTheDocument()
    expect(within(dialog).getByLabelText('Medidas del')).toHaveValue('m2')
    await userEvent.click(within(dialog).getByRole('button', { name: 'Vincular a esas medidas' }))

    await waitFor(() => expect(mocks.linkPhoto).toHaveBeenCalledWith('p2', 'm2'))
    expect(await within(dialog).findByText(/^Medidas del \d/)).toBeInTheDocument()
    expect(within(dialog).queryByRole('button', { name: 'Vincular a esas medidas' })).not.toBeInTheDocument()
  })

  it('al sustituir una foto vinculada dice que sigue vinculada y no vuelve a preguntar', async () => {
    mocks.savePhoto.mockResolvedValue({ data: photo('p2', RECENT, 'front', 'm2'), error: null })
    setup()

    await userEvent.click(await screen.findByRole('button', { name: 'Añadir una foto suelta' }))
    await userEvent.upload(screen.getByLabelText('Elegir la foto suelta'), new File(['x'], 'a.png', { type: 'image/png' }))

    expect(await screen.findByText(/Sigue vinculada a las medidas del/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Dejar sin vincular' })).not.toBeInTheDocument()
  })

  it('al subir otra postura enseña lo guardado en la comparación y junto al formulario', async () => {
    mocks.savePhoto.mockResolvedValue({ data: photo('p9', TODAY, 'back', null), error: null })
    setup()

    await userEvent.click(await screen.findByRole('button', { name: 'Añadir una foto suelta' }))
    await userEvent.click(screen.getAllByRole('button', { name: 'Espalda' }).at(-1) as HTMLElement)
    await userEvent.upload(screen.getByLabelText('Elegir la foto suelta'), new File(['x'], 'a.png', { type: 'image/png' }))

    expect(await screen.findByText('Para comparar falta una foto de espalda de otro día.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /^Espalda, .*Abrir/ })).toBeInTheDocument()
    expect(screen.getAllByRole('button', { name: 'Espalda' })[0]).toHaveAttribute('aria-pressed', 'true')
    expect(mocks.signedUrls).toHaveBeenCalledWith([`h1/u1/${TODAY}/back.jpg`])
  })

  it('sin fotos abre directamente «Foto suelta»', async () => {
    mocks.fetchPhotos.mockResolvedValue({ data: [], error: null })
    setup()

    expect(await screen.findByRole('heading', { name: 'Foto suelta' })).toBeInTheDocument()
  })
})
