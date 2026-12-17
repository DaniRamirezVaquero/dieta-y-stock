import { screen, within } from '@testing-library/react'
import type { UserEvent } from '@testing-library/user-event'

type Choice = 'eaten' | 'other' | 'away' | 'skipped'
type Size = 'light' | 'normal' | 'heavy'

const CHOICE_NAME: Record<Choice, RegExp> = {
  eaten: /^(Comió|Comí)$/,
  other: /^Otra cosa$/,
  away: /^Fuera$/,
  skipped: /^(Se la saltó|Me la salté|Saltada)$/,
}
const SIZE_NAME: Record<Size, RegExp> = { light: /^Ligera$/, normal: /^Normal$/, heavy: /^Copiosa$/ }

// Las píldoras de «¿Cómo fue?» de una persona.
export const choiceGroup = async (name: string) => within(await screen.findByRole('group', { name: `Cómo comió ${name}` }))

export async function choose(user: UserEvent, name: string, choice: Choice) {
  await user.click((await choiceGroup(name)).getByRole('button', { name: CHOICE_NAME[choice] }))
}

export async function chooseSize(user: UserEvent, name: string, size: Size) {
  const group = within(await screen.findByRole('group', { name: `Cuánto comió ${name} fuera` }))
  await user.click(group.getByRole('button', { name: SIZE_NAME[size] }))
}

// La opción elegida de una persona (la píldora con aria-pressed).
export async function chosen(name: string): Promise<Choice> {
  const group = await choiceGroup(name)
  const pressed = group.getAllByRole('button').find((button) => button.getAttribute('aria-pressed') === 'true')
  const found = (Object.keys(CHOICE_NAME) as Choice[]).find((key) => pressed && CHOICE_NAME[key].test(pressed.textContent ?? ''))
  if (!found) throw new Error(`Sin opción elegida para ${name}`)
  return found
}

// El nombre de una fila: abre su menú y elige la acción.
export async function rowAction(user: UserEvent, row: string, action: 'Cambiar' | 'Quitar') {
  await user.click(await screen.findByRole('button', { name: `Opciones de ${row}` }))
  await user.click(await screen.findByRole('menuitem', { name: new RegExp(`^${action}`) }))
}

// «Sale del stock» llega plegada: se despliega para tocar lo que no falta.
export async function expandStock(user: UserEvent) {
  await user.click(await screen.findByRole('button', { name: /^Ver todo lo que sale/ }))
}

// La misma opción para todas las personas a la vez (las tarjetas ya no llevan un control común).
export async function chooseAll(user: UserEvent, choice: Choice) {
  await screen.findAllByRole('group', { name: /^Cómo comió / })
  for (const group of screen.getAllByRole('group', { name: /^Cómo comió / })) {
    await user.click(within(group).getByRole('button', { name: CHOICE_NAME[choice] }))
  }
}
