import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { addDays, todayISO } from '@/lib/dates'
import type { Measurement } from '@/lib/profiles'
import type { MyReader } from '@/lib/reader'
import { ReaderSection } from './ReaderSection'

const mocks = vi.hoisted(() => ({
  fetchMyReader: vi.fn(),
  createReaderInvite: vi.fn(),
  cancelReaderInvite: vi.fn(),
  revokeReader: vi.fn(),
  restoreReader: vi.fn(),
}))
vi.mock('@/lib/reader', () => mocks)

const TODAY = todayISO()
const NOON = (day: string) => `${day}T12:00:00`
const ACTIVE: MyReader = { kind: 'active', linkId: 'l1', name: 'El nutricionista', email: 'nutricionista@demo.test', since: NOON(TODAY) }
const PENDING: MyReader = { kind: 'pending', token: 'abc123', expiresAt: NOON(addDays(TODAY, 7)), expired: false }
const ok = { data: null, error: null }
const answer = (...readers: MyReader[]) =>
  readers.forEach((reader, index) =>
    index === readers.length - 1
      ? mocks.fetchMyReader.mockResolvedValue({ data: reader, error: null })
      : mocks.fetchMyReader.mockResolvedValueOnce({ data: reader, error: null }),
  )

const show = (measurements: Measurement[] = [], otherName: string | null = 'Usuario 2') =>
  render(<ReaderSection userId="u1" otherName={otherName} measurements={measurements} />)

describe('ReaderSection', () => {
  beforeEach(() => {
    Object.values(mocks).forEach((mock) => mock.mockReset().mockResolvedValue(ok))
  })
  afterEach(() => {
    Reflect.deleteProperty(navigator, 'share')
  })

  it('sin lector: dice qué verá y qué no, y crea el enlace', async () => {
    answer({ kind: 'none' }, PENDING)
    show()

    expect(await screen.findByText('Nada de Usuario 2, ni el stock ni la compra')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Crear enlace de invitación' }))

    expect(mocks.createReaderInvite).toHaveBeenCalled()
    expect(await screen.findByRole('heading', { name: 'Enlace sin usar' })).toBeInTheDocument()
  })

  it('sola en casa no nombra a nadie', async () => {
    answer({ kind: 'none' })
    show([], null)
    expect(await screen.findByText('Ni el stock ni la compra')).toBeInTheDocument()
  })

  it('pendiente sin compartir del sistema: copia el enlace entero', async () => {
    const user = userEvent.setup()
    answer(PENDING)
    show()

    expect(await screen.findByText(/, dentro de 7 días$/)).toBeInTheDocument()
    expect(screen.getByText(`${window.location.host}/invitacion/abc123`)).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Copiar enlace' }))

    expect(await navigator.clipboard.readText()).toBe(`${window.location.origin}/invitacion/abc123`)
    expect(screen.getByText('Copiado')).toBeInTheDocument()
  })

  it('pendiente con compartir del sistema, y se puede anular', async () => {
    const share = vi.fn().mockResolvedValue(undefined)
    Object.defineProperty(navigator, 'share', { value: share, configurable: true })
    answer(PENDING, { kind: 'none' })
    show()

    await userEvent.click(await screen.findByRole('button', { name: 'Compartir enlace' }))
    expect(share).toHaveBeenCalledWith({ url: `${window.location.origin}/invitacion/abc123` })
    await userEvent.click(screen.getByRole('button', { name: 'Anular enlace' }))

    expect(mocks.cancelReaderInvite).toHaveBeenCalled()
    expect(await screen.findByRole('button', { name: 'Crear enlace de invitación' })).toBeInTheDocument()
  })

  it('caducado: ofrece crear otro', async () => {
    answer({ ...PENDING, expiresAt: NOON(addDays(TODAY, -7)), expired: true }, PENDING)
    show()

    expect(await screen.findByRole('heading', { name: 'El enlace ha caducado' })).toBeInTheDocument()
    expect(screen.getByText(/sin usarse$/)).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Crear otro enlace' }))
    expect(mocks.createReaderInvite).toHaveBeenCalled()
  })

  it('activo: nombre, email y la última visita marcada', async () => {
    answer(ACTIVE)
    show([{ measuredOn: '2020-03-04', visit: true }, { measuredOn: '2020-05-06', visit: true }, { measuredOn: '2020-07-08' }] as Measurement[])

    expect(await screen.findByRole('heading', { name: 'El nutricionista' })).toBeInTheDocument()
    expect(screen.getByText('nutricionista@demo.test')).toBeInTheDocument()
    expect(screen.getByText(/6 may 2020/)).toBeInTheDocument()
  })

  it('activo sin visitas', async () => {
    answer(ACTIVE)
    show()
    expect(await screen.findByText('Ninguna todavía')).toBeInTheDocument()
  })

  it('quita el acceso sin preguntar y se puede deshacer', async () => {
    answer(ACTIVE, { kind: 'none' }, ACTIVE)
    show()

    await userEvent.click(await screen.findByRole('button', { name: 'Quitar acceso' }))
    expect(mocks.revokeReader).toHaveBeenCalledWith('l1')
    expect(await screen.findByText('El nutricionista ya no ve tus datos.')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Deshacer' }))

    expect(mocks.restoreReader).toHaveBeenCalledWith('l1')
    expect(await screen.findByRole('button', { name: 'Quitar acceso' })).toBeInTheDocument()
    expect(screen.queryByText('El nutricionista ya no ve tus datos.')).not.toBeInTheDocument()
  })

  it('un fallo al guardar se avisa y los botones esperan mientras guarda', async () => {
    let finish: (value: unknown) => void = () => {}
    mocks.createReaderInvite.mockReturnValue(new Promise((resolve) => (finish = resolve)))
    answer({ kind: 'none' })
    show()

    const button = await screen.findByRole('button', { name: 'Crear enlace de invitación' })
    await userEvent.click(button)
    expect(button).toBeDisabled()
    finish({ data: null, error: { message: 'No se ha podido guardar. Inténtalo de nuevo.' } })

    expect(await screen.findByRole('alert')).toHaveTextContent('No se ha podido guardar')
    await waitFor(() => expect(button).toBeEnabled())
  })

  it('si no carga, se puede reintentar', async () => {
    mocks.fetchMyReader.mockResolvedValueOnce({ data: null, error: { message: 'No se ha podido cargar el acceso del nutricionista.' } })
    mocks.fetchMyReader.mockResolvedValue({ data: { kind: 'none' }, error: null })
    show()

    await userEvent.click(await screen.findByRole('button', { name: 'Reintentar' }))
    expect(await screen.findByRole('button', { name: 'Crear enlace de invitación' })).toBeInTheDocument()
  })
})
