import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { ConfirmFinish } from './ConfirmFinish'

function setup(busy = false) {
  const onConfirm = vi.fn()
  render(
    <ConfirmFinish
      label="Se acabó"
      variant="ghost"
      question="¿Seguro que se acabó?"
      detail="No se puede deshacer."
      busy={busy}
      onConfirm={onConfirm}
    />,
  )
  return { onConfirm, user: userEvent.setup() }
}

const trigger = () => screen.getByRole('button', { name: 'Se acabó' })

describe('ConfirmFinish', () => {
  it('pregunta antes de gastar, con el foco en «Cancelar»', async () => {
    const { onConfirm, user } = setup()

    await user.click(trigger())

    expect(screen.getByRole('group', { name: '¿Seguro que se acabó? No se puede deshacer.' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Cancelar' })).toHaveFocus()
    expect(onConfirm).not.toHaveBeenCalled()
  })

  it('al confirmar avisa una vez y devuelve el foco al botón', async () => {
    const { onConfirm, user } = setup()
    await user.click(trigger())

    await user.click(screen.getByRole('button', { name: 'Sí, se acabó' }))

    expect(onConfirm).toHaveBeenCalledTimes(1)
    expect(trigger()).toHaveFocus()
  })

  it.each([
    ['«Cancelar»', async (user: ReturnType<typeof userEvent.setup>) => user.click(screen.getByRole('button', { name: 'Cancelar' }))],
    ['Escape', async (user: ReturnType<typeof userEvent.setup>) => user.keyboard('{Escape}')],
  ])('con %s no gasta nada y vuelve al botón', async (_, leave) => {
    const { onConfirm, user } = setup()
    await user.click(trigger())

    await leave(user)

    expect(onConfirm).not.toHaveBeenCalled()
    expect(screen.queryByRole('group')).not.toBeInTheDocument()
    expect(trigger()).toHaveFocus()
  })

  it('mientras guarda no vuelve a preguntar', async () => {
    const { user } = setup(true)

    await user.click(trigger())

    expect(screen.queryByRole('group')).not.toBeInTheDocument()
  })
})
