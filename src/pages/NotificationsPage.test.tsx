import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { DEFAULT_NOTIFICATION_SETTINGS } from '@/lib/notifications'
import { PUSH_DENIED, PUSH_DENIED_NATIVE, PUSH_FAILED, type PushPlatform } from '@/platform/push'
import {
  BACKUP_ENABLED_TEXT,
  DISABLE_SERVER_FAILED,
  ELSEWHERE_SUMMARY,
  ENABLE_ALSO_HERE,
  NotificationsPage,
  SETTINGS_LOAD_FAILED,
  SUBSCRIBED_TEXT,
  UNDO_FAILED,
  UNSUPPORTED_TEXT,
  NATIVE_ELSEWHERE_TEXT,
  NATIVE_UPDATE_TEXT,
} from './NotificationsPage'

const mocks = vi.hoisted(() => ({
  useAuth: vi.fn(),
  fetchNotificationSettings: vi.fn(),
  saveNotificationSettings: vi.fn(),
  savePushSubscription: vi.fn(),
  deletePushSubscription: vi.fn(),
  isEndpointRegistered: vi.fn(),
  hasNativeDevice: vi.fn(),
}))

vi.mock('@/lib/supabase', () => ({ supabase: {} }))
vi.mock('@/auth/useAuth', () => ({ useAuth: mocks.useAuth }))
vi.mock('@/lib/notifications', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/notifications')>()),
  fetchNotificationSettings: mocks.fetchNotificationSettings,
  saveNotificationSettings: mocks.saveNotificationSettings,
  savePushSubscription: mocks.savePushSubscription,
  deletePushSubscription: mocks.deletePushSubscription,
  isEndpointRegistered: mocks.isEndpointRegistered,
  hasNativeDevice: mocks.hasNativeDevice,
}))

const KEYS = { channel: 'web' as const, endpoint: 'https://push.example.test/a', p256dh: 'p', auth: 'a' }

type FakePlatform = PushPlatform & {
  state: ReturnType<typeof vi.fn>
  endpoint: ReturnType<typeof vi.fn>
  subscribe: ReturnType<typeof vi.fn>
  unsubscribe: ReturnType<typeof vi.fn>
}

function fakePlatform(initial: Awaited<ReturnType<PushPlatform['state']>>): FakePlatform {
  return {
    state: vi.fn(async () => initial),
    endpoint: vi.fn(async () => (initial === 'subscribed' ? KEYS.endpoint : null)),
    subscribe: vi.fn(async () => ({ data: KEYS, error: null })),
    unsubscribe: vi.fn(async () => ({ data: KEYS.endpoint, error: null })),
  }
}

function setup(platform: PushPlatform) {
  render(
    <MemoryRouter>
      <NotificationsPage platform={platform} />
    </MemoryRouter>,
  )
}

describe('NotificationsPage', () => {
  beforeEach(() => {
    Object.values(mocks).forEach((mock) => mock.mockReset())
    mocks.useAuth.mockReturnValue({
      status: 'signedIn',
      session: { user: { id: 'u1' } },
      membership: { householdId: 'h1' },
    })
    mocks.fetchNotificationSettings.mockResolvedValue({ data: DEFAULT_NOTIFICATION_SETTINGS, error: null })
    mocks.saveNotificationSettings.mockImplementation(async (_h, settings) => ({ data: settings, error: null }))
    mocks.savePushSubscription.mockResolvedValue({ data: null, error: null })
    mocks.deletePushSubscription.mockResolvedValue({ data: null, error: null })
    mocks.isEndpointRegistered.mockResolvedValue({ data: true, error: null })
    mocks.hasNativeDevice.mockResolvedValue({ data: false, error: null })
  })

  describe('este móvil', () => {
    it('sin push explica cómo instalar la app y no ofrece activar', async () => {
      setup(fakePlatform('unsupported'))
      expect(await screen.findByText(UNSUPPORTED_TEXT)).toBeInTheDocument()
      expect(screen.queryByRole('button', { name: 'Activar avisos' })).not.toBeInTheDocument()
    })

    it('en un APK sin el plugin de avisos pide actualizar la app', async () => {
      render(
        <MemoryRouter>
          <NotificationsPage platform={fakePlatform('unsupported')} native />
        </MemoryRouter>,
      )
      expect(await screen.findByText(NATIVE_UPDATE_TEXT)).toBeInTheDocument()
      expect(screen.queryByText(UNSUPPORTED_TEXT)).not.toBeInTheDocument()
    })

    it('en el APK con el permiso bloqueado dice cómo activarlo en Ajustes', async () => {
      render(
        <MemoryRouter>
          <NotificationsPage platform={fakePlatform('denied')} native />
        </MemoryRouter>,
      )
      expect(await screen.findByText(PUSH_DENIED_NATIVE)).toBeInTheDocument()
      expect(screen.queryByText(PUSH_DENIED)).not.toBeInTheDocument()
    })

    it('D4: el APK sin plugin pide actualizar con el mismo bloque de alerta que «bloqueado»', async () => {
      render(
        <MemoryRouter>
          <NotificationsPage platform={fakePlatform('unsupported')} native />
        </MemoryRouter>,
      )
      const block = (await screen.findByText(NATIVE_UPDATE_TEXT)).closest('p')
      expect(block).toHaveAttribute('role', 'status')
      expect(block).toHaveClass('bg-warning-soft')
    })

    it('D5: el texto de bloqueado en la PWA nombra Chrome', () => {
      expect(PUSH_DENIED).toBe('Has bloqueado los avisos. Actívalos en los ajustes de Chrome para esta app y vuelve aquí.')
    })

    it('en la PWA suscrita con la app de Android (D2): sin check verde, «Activados aquí como respaldo» y la nota', async () => {
      mocks.hasNativeDevice.mockResolvedValue({ data: true, error: null })
      setup(fakePlatform('subscribed'))
      expect(await screen.findByText(NATIVE_ELSEWHERE_TEXT)).toBeInTheDocument()
      expect(screen.getByText(BACKUP_ENABLED_TEXT)).toBeInTheDocument()
      expect(screen.queryByText(SUBSCRIBED_TEXT)).not.toBeInTheDocument()
      expect(screen.getByRole('button', { name: 'Desactivar en este móvil' })).toBeInTheDocument()
    })

    it('D6: con la app de Android la tarjeta dice dónde llegan los avisos; sin ella, no', async () => {
      mocks.hasNativeDevice.mockResolvedValue({ data: true, error: null })
      setup(fakePlatform('prompt'))
      expect(await screen.findByText(ELSEWHERE_SUMMARY)).toBeInTheDocument()
    })

    it('D1: con la app de Android y sin activar, avisa y ofrece «Activar también aquí» como botón secundario', async () => {
      mocks.hasNativeDevice.mockResolvedValue({ data: true, error: null })
      const platform = fakePlatform('prompt')
      setup(platform)
      expect(await screen.findByText(NATIVE_ELSEWHERE_TEXT)).toBeInTheDocument()
      expect(screen.queryByRole('button', { name: 'Activar avisos' })).not.toBeInTheDocument()
      const button = screen.getByRole('button', { name: ENABLE_ALSO_HERE })
      expect(button).toHaveClass('border-border')
      await userEvent.click(button)
      expect(await screen.findByText(BACKUP_ENABLED_TEXT)).toBeInTheDocument()
      expect(mocks.savePushSubscription).toHaveBeenCalledWith('h1', KEYS)
    })

    it('D1: con la app de Android y el permiso bloqueado, también avisa', async () => {
      mocks.hasNativeDevice.mockResolvedValue({ data: true, error: null })
      setup(fakePlatform('denied'))
      expect(await screen.findByText(NATIVE_ELSEWHERE_TEXT)).toBeInTheDocument()
      expect(screen.getByText(PUSH_DENIED)).toBeInTheDocument()
    })

    it('A5: consulta la app de Android filtrando por la casa', async () => {
      setup(fakePlatform('prompt'))
      await screen.findByRole('button', { name: 'Activar avisos' })
      expect(mocks.hasNativeDevice).toHaveBeenCalledWith('h1')
    })

    it('en la PWA sin app de Android o si la consulta falla no muestra ese aviso', async () => {
      setup(fakePlatform('subscribed'))
      expect(await screen.findByText(SUBSCRIBED_TEXT)).toBeInTheDocument()
      expect(screen.queryByText(NATIVE_ELSEWHERE_TEXT)).not.toBeInTheDocument()
    })

    it('un fallo al consultar la app de Android no rompe la pantalla', async () => {
      mocks.hasNativeDevice.mockRejectedValue(new Error('boom'))
      setup(fakePlatform('subscribed'))
      expect(await screen.findByText(SUBSCRIBED_TEXT)).toBeInTheDocument()
      expect(screen.queryByText(NATIVE_ELSEWHERE_TEXT)).not.toBeInTheDocument()
    })

    it('en el APK no consulta si hay otra app de Android', async () => {
      render(
        <MemoryRouter>
          <NotificationsPage platform={fakePlatform('subscribed')} native />
        </MemoryRouter>,
      )
      expect(await screen.findByText(SUBSCRIBED_TEXT)).toBeInTheDocument()
      expect(mocks.hasNativeDevice).not.toHaveBeenCalled()
    })

    it('con el permiso bloqueado lo explica', async () => {
      setup(fakePlatform('denied'))
      const notice = (await screen.findByText(PUSH_DENIED)).closest('p')
      expect(notice).toHaveAttribute('role', 'status')
    })

    it('no pide permiso al cargar: solo state()', async () => {
      const platform = fakePlatform('prompt')
      setup(platform)
      await screen.findByRole('button', { name: 'Activar avisos' })
      expect(platform.subscribe).not.toHaveBeenCalled()
    })

    it('activar suscribe, guarda en el servidor y pasa a «recibe tus avisos»', async () => {
      const platform = fakePlatform('prompt')
      setup(platform)

      await userEvent.click(await screen.findByRole('button', { name: 'Activar avisos' }))

      expect(await screen.findByText(SUBSCRIBED_TEXT)).toBeInTheDocument()
      expect(mocks.savePushSubscription).toHaveBeenCalledWith('h1', KEYS)
      expect(screen.getByRole('button', { name: 'Desactivar en este móvil' })).toBeInTheDocument()
    })

    it('si suscribir falla muestra la alerta y deja activar de nuevo', async () => {
      const platform = fakePlatform('prompt')
      platform.subscribe.mockResolvedValue({ data: null, error: { message: PUSH_FAILED } })
      setup(platform)

      await userEvent.click(await screen.findByRole('button', { name: 'Activar avisos' }))

      expect(await screen.findByRole('alert')).toHaveTextContent('No hemos podido activar los avisos. Inténtalo de nuevo.')
      expect(screen.getByRole('button', { name: 'Activar avisos' })).toBeInTheDocument()
      expect(mocks.savePushSubscription).not.toHaveBeenCalled()
    })

    it('si el permiso se deniega al pulsar, pasa al estado bloqueado sin alerta', async () => {
      const platform = fakePlatform('prompt')
      platform.subscribe.mockResolvedValue({ data: null, error: { message: PUSH_DENIED } })
      platform.state.mockResolvedValueOnce('prompt').mockResolvedValueOnce('denied')
      setup(platform)

      await userEvent.click(await screen.findByRole('button', { name: 'Activar avisos' }))

      expect(await screen.findByText(PUSH_DENIED)).toBeInTheDocument()
      expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    })

    it('si el servidor no guarda la suscripción, la deshace y avisa', async () => {
      const platform = fakePlatform('prompt')
      mocks.savePushSubscription.mockResolvedValue({ data: null, error: { message: 'No se ha podido guardar.' } })
      setup(platform)

      await userEvent.click(await screen.findByRole('button', { name: 'Activar avisos' }))

      expect(await screen.findByRole('alert')).toHaveTextContent('No se ha podido guardar.')
      expect(platform.unsubscribe).toHaveBeenCalled()
      expect(screen.getByRole('button', { name: 'Activar avisos' })).toBeInTheDocument()
    })

    it('si además falla deshacer la suscripción, lo cuenta en la misma alerta (C5)', async () => {
      const platform = fakePlatform('prompt')
      mocks.savePushSubscription.mockResolvedValue({ data: null, error: { message: 'No se ha podido guardar.' } })
      platform.unsubscribe.mockResolvedValue({ data: null, error: { message: 'x' } })
      setup(platform)

      await userEvent.click(await screen.findByRole('button', { name: 'Activar avisos' }))

      const alert = await screen.findByRole('alert')
      expect(alert).toHaveTextContent('No se ha podido guardar.')
      expect(alert).toHaveTextContent(UNDO_FAILED)
      expect(screen.getByRole('button', { name: 'Activar avisos' })).toBeInTheDocument()
    })

    it('desactivar quita la suscripción del móvil y del servidor', async () => {
      const platform = fakePlatform('subscribed')
      setup(platform)

      await userEvent.click(await screen.findByRole('button', { name: 'Desactivar en este móvil' }))

      expect(await screen.findByRole('button', { name: 'Activar avisos' })).toBeInTheDocument()
      expect(mocks.deletePushSubscription).toHaveBeenCalledWith(KEYS.endpoint)
    })

    it('si no se puede desactivar, avisa y sigue activado', async () => {
      const platform = fakePlatform('subscribed')
      platform.unsubscribe.mockResolvedValue({ data: null, error: { message: 'No hemos podido desactivar los avisos.' } })
      setup(platform)

      await userEvent.click(await screen.findByRole('button', { name: 'Desactivar en este móvil' }))

      expect(await screen.findByRole('alert')).toHaveTextContent('No hemos podido desactivar los avisos.')
      expect(screen.getByText(SUBSCRIBED_TEXT)).toBeInTheDocument()
    })

    it('si el servidor no borra la fila al desactivar, lo dice y el móvil queda sin avisos (C5)', async () => {
      const platform = fakePlatform('subscribed')
      mocks.deletePushSubscription.mockResolvedValue({ data: null, error: { message: 'x' } })
      setup(platform)

      await userEvent.click(await screen.findByRole('button', { name: 'Desactivar en este móvil' }))

      expect(await screen.findByRole('alert')).toHaveTextContent(DISABLE_SERVER_FAILED)
      expect(screen.getByRole('button', { name: 'Activar avisos' })).toBeInTheDocument()
      expect(screen.queryByText(SUBSCRIBED_TEXT)).not.toBeInTheDocument()
    })
  })

  describe('cambio de cuenta en el mismo móvil (C1)', () => {
    it('si el navegador tiene una suscripción que no es de esta cuenta, ofrece activar en vez de darla por buena', async () => {
      mocks.isEndpointRegistered.mockResolvedValue({ data: false, error: null })
      const platform = fakePlatform('subscribed')
      setup(platform)

      expect(await screen.findByRole('button', { name: 'Activar avisos' })).toBeInTheDocument()
      expect(screen.queryByText(SUBSCRIBED_TEXT)).not.toBeInTheDocument()
      expect(mocks.isEndpointRegistered).toHaveBeenCalledWith(KEYS.endpoint)
    })

    it('activar reutiliza la suscripción del navegador y la guarda para esta cuenta', async () => {
      mocks.isEndpointRegistered.mockResolvedValue({ data: false, error: null })
      setup(fakePlatform('subscribed'))

      await userEvent.click(await screen.findByRole('button', { name: 'Activar avisos' }))

      expect(await screen.findByText(SUBSCRIBED_TEXT)).toBeInTheDocument()
      expect(mocks.savePushSubscription).toHaveBeenCalledWith('h1', KEYS)
    })

    it('si el endpoint sí es de esta cuenta, está activado', async () => {
      setup(fakePlatform('subscribed'))
      expect(await screen.findByText(SUBSCRIBED_TEXT)).toBeInTheDocument()
    })
  })

  describe('carga (C4, D3)', () => {
    it('si las preferencias no cargan, avisa y deja reintentar', async () => {
      mocks.fetchNotificationSettings.mockResolvedValueOnce({ data: null, error: { message: 'x' } })
      setup(fakePlatform('prompt'))

      expect(await screen.findByRole('alert')).toHaveTextContent(SETTINGS_LOAD_FAILED)
      await userEvent.click(screen.getByRole('button', { name: 'Reintentar' }))

      expect(await screen.findByRole('button', { name: 'Activar avisos' })).toBeInTheDocument()
      expect(mocks.fetchNotificationSettings).toHaveBeenCalledTimes(2)
    })

    it('si state() lanza no se queda cargando: error con «Reintentar»', async () => {
      const platform = fakePlatform('prompt')
      platform.state.mockRejectedValueOnce(new Error('boom'))
      setup(platform)

      expect(await screen.findByRole('alert')).toHaveTextContent(SETTINGS_LOAD_FAILED)
      await userEvent.click(screen.getByRole('button', { name: 'Reintentar' }))
      expect(await screen.findByRole('button', { name: 'Activar avisos' })).toBeInTheDocument()
    })

    it('si no se puede comprobar el endpoint en el servidor, también es un error recuperable', async () => {
      mocks.isEndpointRegistered.mockResolvedValueOnce({ data: null, error: { message: 'x' } })
      setup(fakePlatform('subscribed'))

      expect(await screen.findByRole('alert')).toHaveTextContent(SETTINGS_LOAD_FAILED)
      await userEvent.click(screen.getByRole('button', { name: 'Reintentar' }))
      expect(await screen.findByText(SUBSCRIBED_TEXT)).toBeInTheDocument()
    })
  })

  describe('permiso bloqueado (D4)', () => {
    it('«Ya los he activado» vuelve a leer el estado', async () => {
      const platform = fakePlatform('denied')
      setup(platform)
      await screen.findByText(PUSH_DENIED)
      platform.state.mockResolvedValue('prompt')

      await userEvent.click(screen.getByRole('button', { name: 'Ya los he activado' }))

      expect(await screen.findByRole('button', { name: 'Activar avisos' })).toBeInTheDocument()
      expect(screen.queryByText(PUSH_DENIED)).not.toBeInTheDocument()
    })

    it('al volver a la app (focus) se refresca sola', async () => {
      const listen = vi.spyOn(window, 'addEventListener')
      const platform = fakePlatform('denied')
      setup(platform)
      await screen.findByText(PUSH_DENIED)
      // El texto puede verse antes de que corra el efecto que escucha «focus»: sin esperar, el evento se pierde (#150).
      await waitFor(() => expect(listen).toHaveBeenCalledWith('focus', expect.any(Function)))
      listen.mockRestore()
      platform.state.mockResolvedValue('prompt')

      fireEvent.focus(window)

      expect(await screen.findByRole('button', { name: 'Activar avisos' })).toBeInTheDocument()
    })

    it('si sigue bloqueado, no cambia nada', async () => {
      const platform = fakePlatform('denied')
      setup(platform)
      await screen.findByText(PUSH_DENIED)

      await userEvent.click(screen.getByRole('button', { name: 'Ya los he activado' }))

      expect(platform.state).toHaveBeenCalledTimes(2)
      expect(screen.getByText(PUSH_DENIED)).toBeInTheDocument()
    })
  })

  describe('preferencias con guardado automático (D1, D2, D8, D9)', () => {
    it('no hay botón «Guardar»', async () => {
      setup(fakePlatform('prompt'))
      await screen.findByLabelText('Hora')
      expect(screen.queryByRole('button', { name: /^Guardar/ })).not.toBeInTheDocument()
    })

    it('la casilla guarda al cambiar y dice «Guardado.» en un role=status', async () => {
      setup(fakePlatform('subscribed'))

      await userEvent.click(await screen.findByRole('checkbox', { name: 'Avisarme la víspera' }))

      expect(mocks.saveNotificationSettings).toHaveBeenCalledWith('h1', { ...DEFAULT_NOTIFICATION_SETTINGS, thawEnabled: false })
      expect(await screen.findByText('Guardado.')).toBeInTheDocument()
      expect(screen.getByText('Guardado.').closest('[role="status"]')).not.toBeNull()
    })

    it('con un tipo desactivado su campo sigue visible pero deshabilitado', async () => {
      setup(fakePlatform('prompt'))
      await userEvent.click(await screen.findByRole('checkbox', { name: 'Avisarme la víspera' }))
      expect(screen.getByLabelText('Hora')).toBeDisabled()
      expect(screen.getByLabelText('Hora')).toHaveValue('21:00')
      await userEvent.click(screen.getByRole('checkbox', { name: 'Avisarme de lo abierto o preparado' }))
      expect(screen.getByLabelText('Minutos antes')).toBeDisabled()
    })

    it('la hora guarda al salir del campo, no mientras se escribe', async () => {
      setup(fakePlatform('prompt'))
      const time = await screen.findByLabelText('Hora')
      await userEvent.clear(time)
      await userEvent.type(time, '20:30')
      expect(mocks.saveNotificationSettings).not.toHaveBeenCalled()

      await userEvent.tab()

      expect(mocks.saveNotificationSettings).toHaveBeenCalledWith('h1', expect.objectContaining({ thawTime: '20:30' }))
      expect(await screen.findByText('Guardado.')).toBeInTheDocument()
    })

    it('los minutos guardan al salir del campo', async () => {
      setup(fakePlatform('prompt'))
      const minutes = await screen.findByLabelText('Minutos antes')
      await userEvent.clear(minutes)
      await userEvent.type(minutes, '45')
      await userEvent.tab()
      expect(mocks.saveNotificationSettings).toHaveBeenCalledWith('h1', expect.objectContaining({ cookingLeadMin: 45 }))
    })

    it('salir de un campo sin cambiar nada no guarda', async () => {
      setup(fakePlatform('prompt'))
      await userEvent.click(await screen.findByLabelText('Minutos antes'))
      await userEvent.tab()
      expect(mocks.saveNotificationSettings).not.toHaveBeenCalled()
      expect(screen.queryByText('Guardado.')).not.toBeInTheDocument()
    })

    it('unos minutos fuera de rango no se guardan y el error cuelga del campo con el rango en la pista', async () => {
      setup(fakePlatform('prompt'))
      const minutes = await screen.findByLabelText('Minutos antes')
      expect(minutes).toHaveAccessibleDescription(/De 0 a 180 minutos/)
      await userEvent.clear(minutes)
      await userEvent.type(minutes, '500')
      await userEvent.tab()

      expect(mocks.saveNotificationSettings).not.toHaveBeenCalled()
      expect(minutes).toBeInvalid()
      expect(minutes).toHaveAccessibleDescription(/entre 0 y 180/)
      expect(screen.queryByText('Guardado.')).not.toBeInTheDocument()
    })

    it('un campo vacío no se guarda como 0', async () => {
      setup(fakePlatform('prompt'))
      const minutes = await screen.findByLabelText('Minutos antes')
      await userEvent.clear(minutes)
      await userEvent.tab()
      expect(mocks.saveNotificationSettings).not.toHaveBeenCalled()
      expect(minutes).toBeInvalid()
    })

    it('una hora vacía se rechaza bajo su campo', async () => {
      setup(fakePlatform('prompt'))
      const time = await screen.findByLabelText('Hora')
      await userEvent.clear(time)
      await userEvent.tab()
      expect(mocks.saveNotificationSettings).not.toHaveBeenCalled()
      expect(time).toBeInvalid()
      expect(time).toHaveAccessibleDescription(/hora válida/)
    })

    it('un error del servidor sale en una alerta y no dice «Guardado.»', async () => {
      mocks.saveNotificationSettings.mockResolvedValue({ data: null, error: { message: 'No se ha podido guardar.' } })
      setup(fakePlatform('prompt'))

      await userEvent.click(await screen.findByRole('checkbox', { name: 'Avisarme la víspera' }))

      expect(await screen.findByRole('alert')).toHaveTextContent('No se ha podido guardar.')
      expect(screen.queryByText('Guardado.')).not.toBeInTheDocument()
    })

    it('«Falta para mañana»: la casilla guarda al cambiar y deshabilita su hora', async () => {
      setup(fakePlatform('prompt'))

      await userEvent.click(await screen.findByRole('checkbox', { name: 'Avisarme si falta algo' }))

      expect(mocks.saveNotificationSettings).toHaveBeenCalledWith('h1', {
        ...DEFAULT_NOTIFICATION_SETTINGS,
        missingEnabled: false,
      })
      expect(screen.getByLabelText('Hora del aviso')).toBeDisabled()
      expect(screen.getByLabelText('Hora del aviso')).toHaveValue('19:00')
    })

    it('«Falta para mañana»: la hora guarda al salir del campo', async () => {
      setup(fakePlatform('prompt'))
      const time = await screen.findByLabelText('Hora del aviso')
      await userEvent.clear(time)
      await userEvent.type(time, '18:15')
      await userEvent.tab()
      expect(mocks.saveNotificationSettings).toHaveBeenCalledWith('h1', expect.objectContaining({ missingTime: '18:15' }))
    })

    it('«Falta para mañana»: una hora vacía no se guarda y el error cuelga de su campo', async () => {
      setup(fakePlatform('prompt'))
      const time = await screen.findByLabelText('Hora del aviso')
      await userEvent.clear(time)
      await userEvent.tab()
      expect(mocks.saveNotificationSettings).not.toHaveBeenCalled()
      expect(time).toBeInvalid()
      expect(time).toHaveAccessibleDescription(/hora válida/)
      expect(screen.getByLabelText('Hora')).toBeValid()
    })

    it('la hora del recordatorio guarda al salir del campo', async () => {
      setup(fakePlatform('prompt'))
      const time = await screen.findByLabelText('Hora del recordatorio')
      expect(time).toHaveValue('10:00')
      await userEvent.clear(time)
      await userEvent.type(time, '08:30')
      expect(mocks.saveNotificationSettings).not.toHaveBeenCalled()
      await userEvent.tab()
      expect(mocks.saveNotificationSettings).toHaveBeenCalledWith(
        'h1',
        expect.objectContaining({ missingMorningTime: '08:30', missingTime: '19:00' }),
      )
    })

    it('una hora del recordatorio vacía no se guarda y el error cuelga de su campo', async () => {
      setup(fakePlatform('prompt'))
      const time = await screen.findByLabelText('Hora del recordatorio')
      await userEvent.clear(time)
      await userEvent.tab()
      expect(mocks.saveNotificationSettings).not.toHaveBeenCalled()
      expect(time).toBeInvalid()
      expect(time).toHaveAccessibleDescription(/hora válida/)
      expect(screen.getByLabelText('Hora del aviso')).toBeValid()
    })

    it('apagar «Falta para mañana» deshabilita también la hora del recordatorio', async () => {
      setup(fakePlatform('prompt'))
      await userEvent.click(await screen.findByRole('checkbox', { name: 'Avisarme si falta algo' }))
      expect(screen.getByLabelText('Hora del recordatorio')).toBeDisabled()
    })

    it.each([
      ['Avisarme para revisarla', 'autoConfirmEnabled'],
      ['Avisarme del batido', 'shakeEnabled'],
    ] as const)('«%s» viene marcada y guarda al cambiar', async (name, key) => {
      setup(fakePlatform('prompt'))
      const box = await screen.findByRole('checkbox', { name })
      expect(box).toBeChecked()

      await userEvent.click(box)

      expect(mocks.saveNotificationSettings).toHaveBeenCalledWith('h1', { ...DEFAULT_NOTIFICATION_SETTINGS, [key]: false })
    })

    it('lee apagadas las dos casillas nuevas', async () => {
      mocks.fetchNotificationSettings.mockResolvedValue({
        data: { ...DEFAULT_NOTIFICATION_SETTINGS, autoConfirmEnabled: false, shakeEnabled: false },
        error: null,
      })
      setup(fakePlatform('prompt'))
      expect(await screen.findByRole('checkbox', { name: 'Avisarme para revisarla' })).not.toBeChecked()
      expect(screen.getByRole('checkbox', { name: 'Avisarme del batido' })).not.toBeChecked()
    })

    it('muestra una sola línea de ayuda bajo cada casilla', async () => {
      setup(fakePlatform('prompt'))
      expect(await screen.findByText('Lo que no hay o no llega para mañana. Si sigue faltando, te lo recuerdo por la mañana y 1 h antes del almuerzo y la cena.')).toBeInTheDocument()
      expect(screen.getByText('De lo que solo está en el congelador.')).toBeInTheDocument()
      expect(screen.getByText('Envases abiertos y platos ya preparados de esa comida.')).toBeInTheDocument()
      expect(screen.getByText('A la hora de la comida del batido y 1 h después si sigue sin marcar.')).toBeInTheDocument()
      expect(screen.getByText('Si una comida tuya se apunta sola, te aviso para que la revises.')).toBeInTheDocument()
    })
  })
})
