import { screen, within } from '@testing-library/react'
import type { UserEvent } from '@testing-library/user-event'

const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

// Abre la hoja «Unidad» de un campo de cantidad (`QuantityField`) y elige una opción por su nombre («g» = «Gramos (g)»).
// `chip` acota qué chip se toca cuando hay varios (por defecto, el único de la pantalla).
export async function chooseUnit(user: UserEvent, option: string, chip?: HTMLElement) {
  const trigger = chip ?? screen.getByRole('button', { name: /^Unidad: .*Cambiar unidad$/ })
  await user.click(trigger)
  const sheet = await screen.findByRole('dialog', { name: 'Unidad' })
  const name = option === 'g' ? 'Gramos (g)' : option
  await user.click(within(sheet).getByRole('option', { name: new RegExp(`^${escape(name)}`) }))
}
