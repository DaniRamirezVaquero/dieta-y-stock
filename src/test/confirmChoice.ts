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

// Con varias personas las tarjetas salen plegadas salvo la de quien mira (#361), y la de «también» siempre.
export async function openCards(user: UserEvent) {
  await screen.findAllByRole('group')
  const closed = document.querySelectorAll<HTMLElement>('[data-person-card] button[aria-expanded="false"][aria-controls$="-body"]')
  for (const toggle of closed) await user.click(toggle)
}

// Con varias personas las píldoras de cada una van plegadas tras «Cambiar» (un solo «¿Cómo fue?» arriba): se despliegan.
async function openChoice(user: UserEvent, name: string) {
  await screen.findByRole('group', { name })
  await openCards(user)
  const toggle = screen.queryByRole('button', { name: `Cambiar cómo comió ${name}` })
  if (toggle) await user.click(toggle)
}

// Despliega las píldoras de todas las personas (con varias, van plegadas tras «Cambiar»).
export async function openChoices(user: UserEvent) {
  await openCards(user)
  for (const toggle of screen.queryAllByRole('button', { name: /^Cambiar cómo comió / })) await user.click(toggle)
}

export async function choose(user: UserEvent, name: string, choice: Choice) {
  await openChoice(user, name)
  await user.click((await choiceGroup(name)).getByRole('button', { name: CHOICE_NAME[choice] }))
}

export async function chooseSize(user: UserEvent, name: string, size: Size) {
  const group = within(await screen.findByRole('group', { name: `Cuánto comió ${name} fuera` }))
  await user.click(group.getByRole('button', { name: SIZE_NAME[size] }))
}

// La opción elegida de una persona (la píldora con aria-pressed).
export async function chosen(name: string): Promise<Choice> {
  await screen.findByRole('group', { name })
  const group = screen.queryByRole('group', { name: `Cómo comió ${name}` })
  // Plegada (varias personas, todas igual): la elección se lee en el resumen de su tarjeta.
  const buttons = group
    ? within(group).getAllByRole('button').filter((button) => button.getAttribute('aria-pressed') === 'true')
    : []
  const texts = group
    ? buttons.map((button) => button.textContent ?? '')
    : (Object.values(CHOICE_NAME) as RegExp[]).flatMap((pattern) =>
        within(screen.getByRole('group', { name })).queryAllByText(pattern).map((node) => node.textContent ?? ''),
      )
  const found = (Object.keys(CHOICE_NAME) as Choice[]).find((key) => texts.some((text) => CHOICE_NAME[key].test(text)))
  if (!found) throw new Error(`Sin opción elegida para ${name}`)
  return found
}

// El nombre de una fila: abre su menú y elige la acción.
export async function rowAction(user: UserEvent, row: string, action: 'Cambiar' | 'Quitar') {
  await user.click(await screen.findByRole('button', { name: `Opciones de ${row}` }))
  await user.click(await screen.findByRole('menuitem', { name: new RegExp(`^${action}`) }))
}

// «Revisar stock» llega plegado salvo que algo necesite atención.
export async function openStock(user: UserEvent) {
  const toggle = await screen.findByRole('button', { name: /^Revisar stock/ })
  if (toggle.getAttribute('aria-expanded') === 'false') await user.click(toggle)
}

// «Sale del stock» llega plegada: se despliega para tocar lo que no falta.
export async function expandStock(user: UserEvent) {
  await openStock(user)
  await screen.findByRole('group', { name: 'Sale del stock' })
  // Si todo pide atención (p. ej. falta todo) no hay nada que desplegar.
  const toggle = screen.queryByRole('button', { name: /^Ver todo lo que sale/ })
  if (toggle) await user.click(toggle)
}

// La misma opción para todas las personas a la vez (las tarjetas ya no llevan un control común).
export async function chooseAll(user: UserEvent, choice: Choice) {
  await openChoices(user)
  await screen.findAllByRole('group', { name: /^Cómo comió / })
  for (const group of screen.getAllByRole('group', { name: /^Cómo comió / })) {
    await user.click(within(group).getByRole('button', { name: CHOICE_NAME[choice] }))
  }
}
