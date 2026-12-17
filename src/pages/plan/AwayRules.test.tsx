import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { AwayRule } from '@/lib/planAwayRules'
import { FoldSection } from '@/components/FoldSection'
import { AwayRules } from './AwayRules'

const mocks = vi.hoisted(() => ({ fetchAwayRules: vi.fn(), createAwayRule: vi.fn(), removeAwayRule: vi.fn() }))
vi.mock('@/lib/supabase', () => ({ supabase: {} }))
vi.mock('@/lib/plan', () => mocks)

const PEOPLE = [
  { userId: 'u1', name: 'Dani', person: 1 as const },
  { userId: 'u2', name: 'Ana', person: 2 as const },
]
const rule = (extra: Partial<AwayRule> = {}): AwayRule => ({
  id: 'r1',
  userId: 'u1',
  meal: 'breakfast',
  weekdays: [1, 3],
  startsOn: '2026-11-30',
  endsOn: null,
  ...extra,
})
const ok = (data: unknown) => ({ data, error: null })
const failed = (message: string) => ({ data: null, error: { message } })

type HarnessProps = { people: typeof PEOPLE; userId: string; isAdmin: boolean; onChanged: () => void }
// Dentro de su plegable, como en «Semana»: él pone el título y el botón de abrir.
function Harness({ people, userId, isAdmin, onChanged }: HarnessProps) {
  const [open, setOpen] = useState(false)
  return (
    <FoldSection id="rules" title="Fuera cada semana" open={open} onToggle={() => setOpen((now) => !now)}>
      <AwayRules open={open} householdId="h1" people={people} userId={userId} isAdmin={isAdmin} onChanged={onChanged} />
    </FoldSection>
  )
}

function setup({ people = PEOPLE, userId = 'u1', isAdmin = true } = {}) {
  const onChanged = vi.fn()
  render(<Harness people={people} userId={userId} isAdmin={isAdmin} onChanged={onChanged} />)
  return { user: userEvent.setup({ advanceTimers: () => undefined }), onChanged }
}
type User = ReturnType<typeof userEvent.setup>
// La lista y el formulario tienen cada uno su aviso: se busca por texto.
const expectAlert = (text: string) =>
  expect(screen.getByText(text, { exact: false })).toHaveAttribute('role', 'alert')
const toggle = () => screen.getByRole('button', { name: 'Fuera cada semana' })
const open = (user: User) => user.click(toggle())
const confirm = (user: User) => user.click(screen.getByRole('button', { name: 'Sí, quitar' }))
const save = (user: User) => user.click(screen.getByRole('button', { name: 'Guardar regla' }))
const setDate = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } })

beforeEach(() => {
  mocks.fetchAwayRules.mockReset().mockResolvedValue(ok([]))
  mocks.createAwayRule.mockReset().mockResolvedValue(ok(null))
  mocks.removeAwayRule.mockReset().mockResolvedValue(ok(null))
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date(2026, 10, 26, 12))
})
afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
})

describe('AwayRules', () => {
  it('empieza plegada, sin pedir nada; al abrirla carga las reglas y enfoca la tarjeta', async () => {
    const { user } = setup()
    expect(toggle()).toHaveAttribute('aria-expanded', 'false')
    expect(mocks.fetchAwayRules).not.toHaveBeenCalled()

    await open(user)

    expect(toggle()).toHaveAttribute('aria-expanded', 'true')
    expect(mocks.fetchAwayRules).toHaveBeenCalledWith('h1')
    expect(await screen.findByText('Aún no hay reglas.')).toBeVisible()
    expect(screen.getByRole('region', { name: 'Reglas de fuera cada semana' })).toHaveFocus()
    expect(screen.getByLabelText('Desde')).toHaveValue('2026-11-26')
    expect(screen.getByLabelText('Hasta')).toHaveValue('')
  })

  // Regresión: sus «Desde» y «Hasta» ocultos chocaban con los de «Fuera varios días».
  it('sin abrirla no pinta el formulario; una vez abierta, plegarla conserva lo elegido', async () => {
    const { user } = setup()
    expect(screen.queryByLabelText('Hasta')).not.toBeInTheDocument()

    await open(user)
    await user.click(screen.getByRole('checkbox', { name: 'Lunes' }))
    await open(user)
    await open(user)

    expect(screen.getByRole('checkbox', { name: 'Lunes' })).toBeChecked()
  })

  it('lista las reglas en marcha o por empezar, con su resumen', async () => {
    mocks.fetchAwayRules.mockResolvedValue(
      ok([
        rule(),
        rule({ id: 'vieja', userId: 'u2', meal: 'dinner', startsOn: '2026-11-01', endsOn: '2026-11-25' }),
        rule({ id: 'fuera-de-casa', userId: 'u9' }),
      ]),
    )
    const { user } = setup()
    await open(user)

    const rows = await screen.findAllByRole('listitem')
    expect(rows).toHaveLength(1)
    expect(rows[0]).toHaveTextContent('Dani')
    expect(rows[0]).toHaveTextContent('Desayuno · lunes y miércoles · desde el lunes 30 nov')
  })

  it('crea una regla, lo dice, recarga la lista y avisa al plan', async () => {
    const { user, onChanged } = setup()
    await open(user)
    await user.selectOptions(screen.getByLabelText('Quién'), 'u2')
    await user.selectOptions(screen.getByLabelText('Comida'), 'dinner')
    await user.click(screen.getByRole('checkbox', { name: 'Miércoles' }))
    await user.click(screen.getByRole('checkbox', { name: 'Lunes' }))
    setDate('Desde', '2026-11-30')
    await save(user)

    expect(mocks.createAwayRule).toHaveBeenCalledWith('h1', {
      userId: 'u2',
      meal: 'dinner',
      weekdays: [1, 3],
      startsOn: '2026-11-30',
      endsOn: null,
    })
    expect(screen.getByText('Ana hará la cena fuera los lunes y miércoles.')).toHaveAttribute('role', 'status')
    expect(screen.getByRole('checkbox', { name: 'Lunes' })).not.toBeChecked()
    expect(mocks.fetchAwayRules).toHaveBeenCalledTimes(2)
    expect(onChanged).toHaveBeenCalledTimes(1)
  })

  it('explica cómo comer en casa un día suelto', async () => {
    const { user } = setup()
    await open(user)
    expect(screen.getByText(/Si un día comes en casa, desmarca «fuera» en esa comida\./)).toBeVisible()
  })

  // Regresión: el botón se desactiva al guardar y el foco caía al fondo de la página.
  it('al guardar, el foco pasa al aviso cuando ya tiene texto', async () => {
    const { user } = setup()
    await open(user)
    await user.click(screen.getByRole('checkbox', { name: 'Lunes' }))
    const focused: string[] = []
    vi.spyOn(HTMLElement.prototype, 'focus').mockImplementation(function (this: HTMLElement) {
      if (this.getAttribute('role') === 'status') focused.push(this.textContent)
    })
    await save(user)

    expect(focused).toEqual(['Dani hará el desayuno fuera los lunes.'])
  })

  it('manda «Hasta» si se rellena y permite desmarcar un día', async () => {
    const { user } = setup()
    await open(user)
    await user.click(screen.getByRole('checkbox', { name: 'Lunes' }))
    await user.click(screen.getByRole('checkbox', { name: 'Martes' }))
    await user.click(screen.getByRole('checkbox', { name: 'Lunes' }))
    setDate('Hasta', '2026-12-18')
    await save(user)

    expect(mocks.createAwayRule.mock.calls[0][1]).toMatchObject({ weekdays: [2], endsOn: '2026-12-18' })
  })

  it('sin días lo dice y lleva el foco a los días', async () => {
    const { user, onChanged } = setup()
    await open(user)
    await save(user)

    expectAlert('Elige al menos un día.')
    expect(screen.getByRole('checkbox', { name: 'Lunes' })).toHaveFocus()
    expect(mocks.createAwayRule).not.toHaveBeenCalled()
    expect(onChanged).not.toHaveBeenCalled()
  })

  it.each([
    ['Desde', '2026-11-25', 'Elige un «Desde» de hoy en adelante.'],
    ['Hasta', '2026-11-25', '«Hasta» no puede ser antes de «Desde».'],
  ])('un «%s» que no vale lo dice y se lleva el foco', async (label, value, message) => {
    const { user } = setup()
    await open(user)
    await user.click(screen.getByRole('checkbox', { name: 'Lunes' }))
    setDate(label, value)
    await save(user)

    expectAlert(message)
    expect(screen.getByLabelText(label)).toHaveFocus()
    expect(screen.getByLabelText(label)).toHaveAttribute('aria-invalid', 'true')
    expect(mocks.createAwayRule).not.toHaveBeenCalled()
  })

  it('si falla al guardar, enseña el error y conserva lo elegido', async () => {
    mocks.createAwayRule.mockResolvedValue(failed('Esa persona ya no está en la casa.'))
    const { user, onChanged } = setup()
    await open(user)
    await user.click(screen.getByRole('checkbox', { name: 'Lunes' }))
    await save(user)

    expectAlert('Esa persona ya no está en la casa.')
    expect(screen.getByRole('checkbox', { name: 'Lunes' })).toBeChecked()
    expect(onChanged).not.toHaveBeenCalled()
  })

  it('pregunta antes de quitar y «Cancelar» la deja como estaba', async () => {
    mocks.fetchAwayRules.mockResolvedValue(ok([rule()]))
    const { user } = setup()
    await open(user)
    await user.click(await screen.findByRole('button', { name: /^Quitar la regla de Dani/ }))
    expect(screen.getByText('¿Quitar esta regla de Dani?')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Cancelar' })).toHaveFocus()
    await user.click(screen.getByRole('button', { name: 'Cancelar' }))

    expect(mocks.removeAwayRule).not.toHaveBeenCalled()
    expect(screen.getByRole('button', { name: /^Quitar la regla de Dani/ })).toHaveFocus()
  })

  it('quita una regla, lo dice, lleva el foco al aviso y avisa al plan', async () => {
    mocks.fetchAwayRules.mockResolvedValueOnce(ok([rule()])).mockResolvedValue(ok([]))
    const { user, onChanged } = setup()
    await open(user)
    await user.click(await screen.findByRole('button', { name: /^Quitar la regla de Dani/ }))
    await confirm(user)

    expect(mocks.removeAwayRule).toHaveBeenCalledWith(rule())
    const notice = screen.getByText('Quitada la regla de Dani.')
    expect(notice).toHaveFocus()
    expect(await screen.findByText('Aún no hay reglas.')).toBeVisible()
    expect(onChanged).toHaveBeenCalledTimes(1)
  })

  // Regresión: se enfocaba el aviso aún vacío, que está oculto (empty:hidden) y un navegador no lo enfoca.
  it('solo enfoca el aviso cuando ya tiene texto', async () => {
    mocks.fetchAwayRules.mockResolvedValueOnce(ok([rule()])).mockResolvedValue(ok([]))
    const { user } = setup()
    await open(user)
    const remove = await screen.findByRole('button', { name: /^Quitar la regla/ })
    const focused: string[] = []
    vi.spyOn(HTMLElement.prototype, 'focus').mockImplementation(function (this: HTMLElement) {
      if (this.getAttribute('role') === 'status') focused.push(this.textContent)
    })
    await user.click(remove)
    await confirm(user)

    expect(focused).toEqual(['Quitada la regla de Dani.'])
  })

  // Regresión: la fila seguía pulsable hasta que volvía la recarga y el segundo toque daba un error falso.
  it('la fila quitada desaparece sin esperar a la recarga', async () => {
    mocks.fetchAwayRules.mockResolvedValueOnce(ok([rule()])).mockReturnValue(new Promise(() => undefined))
    const { user } = setup()
    await open(user)
    await user.click(await screen.findByRole('button', { name: /^Quitar la regla/ }))
    await confirm(user)

    expect(screen.queryByRole('listitem')).not.toBeInTheDocument()
  })

  it('si falla al quitar, enseña el error, recarga la lista y no avisa al plan', async () => {
    mocks.fetchAwayRules.mockResolvedValue(ok([rule()]))
    mocks.removeAwayRule.mockResolvedValue(failed('Ya no existe. Vuelve al plan y recarga.'))
    const { user, onChanged } = setup()
    await open(user)
    await user.click(await screen.findByRole('button', { name: /^Quitar la regla/ }))
    await confirm(user)

    expectAlert('Ya no existe')
    expect(mocks.fetchAwayRules).toHaveBeenCalledTimes(2)
    expect(onChanged).not.toHaveBeenCalled()
  })

  it('quien no es admin ve las reglas de la casa pero solo quita y crea las suyas', async () => {
    mocks.fetchAwayRules.mockResolvedValue(ok([rule(), rule({ id: 'r2', userId: 'u2' })]))
    const { user } = setup({ userId: 'u2', isAdmin: false })
    await open(user)

    const rows = await screen.findAllByRole('listitem')
    expect(within(rows[0]).queryByRole('button')).not.toBeInTheDocument()
    expect(within(rows[1]).getByRole('button')).toHaveTextContent('Quitar')
    expect(screen.queryByLabelText('Quién')).not.toBeInTheDocument()
    await user.click(screen.getByRole('checkbox', { name: 'Lunes' }))
    await save(user)
    expect(mocks.createAwayRule.mock.calls[0][1]).toMatchObject({ userId: 'u2' })
  })

  it('con una sola persona en la casa no pregunta quién', async () => {
    const { user } = setup({ people: [PEOPLE[0]] })
    await open(user)
    expect(screen.queryByLabelText('Quién')).not.toBeInTheDocument()
  })

  it('si no se pueden cargar las reglas, lo dice y deja reintentar', async () => {
    mocks.fetchAwayRules.mockResolvedValueOnce(failed('No se han podido cargar.')).mockResolvedValue(ok([rule()]))
    const { user } = setup()
    await open(user)

    expect(await screen.findByText('No se han podido cargar.')).toHaveAttribute('role', 'alert')
    await user.click(screen.getByRole('button', { name: 'Reintentar' }))
    expect(await screen.findAllByRole('listitem')).toHaveLength(1)
  })

  it('al volver a la pantalla la tarjeta vuelve cerrada: los pliegues no se recuerdan', async () => {
    const { user } = setup()
    await open(user)
    cleanup()
    setup()
    expect(toggle()).not.toHaveAttribute('aria-expanded', 'true')
    expect(screen.queryByLabelText('Desde')).not.toBeInTheDocument()
  })

  it('al volver con la tarjeta abierta no le roba el foco a quien llega', async () => {
    const { user } = setup()
    await open(user)
    cleanup()
    setup()
    expect(document.body).toHaveFocus()
  })
})
