import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { sentenceCase } from '@/lib/text'

// Abre un SearchSelect desde su disparador, filtra por el nombre (se pega, no se teclea: es más rápido) y elige la opción.
export async function pickOption(trigger: HTMLElement, option: string) {
  // Sin retardo entre eventos: con muchas filas, el de por defecto multiplica la espera.
  const user = userEvent.setup({ delay: null })
  await user.click(trigger)
  const sheet = await screen.findByRole('dialog')
  // Las acciones fijadas se ven sin buscar, y buscarlas rellenaría su texto como nombre del alimento nuevo.
  if (!option.startsWith('Crear ')) {
    await user.click(within(sheet).getByLabelText('Buscar'))
    await user.paste(option)
  }
  await user.click(within(sheet).getByRole('button', { name: option }))
}

// Busca `query` y toca el pie «Crear «X» a mano»: el nombre debería llegar prellenado.
export async function createFromSearch(trigger: HTMLElement, query: string) {
  const user = userEvent.setup({ delay: null })
  await user.click(trigger)
  const sheet = await screen.findByRole('dialog')
  await user.click(within(sheet).getByLabelText('Buscar'))
  await user.paste(query)
  await user.click(within(sheet).getByRole('button', { name: `Crear «${sentenceCase(query)}» a mano` }))
}
