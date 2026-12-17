import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'

// Ficha de un alimento nuevo: el nombre es un buscador y el resto de la ficha espera a «Crear «X» a mano».
// Con `name`, lo escribe antes (se pega: es más rápido); sin él, usa el que ya trae la ficha.
export async function openManualFood(name?: string) {
  const user = userEvent.setup({ delay: null })
  const field = screen.getByLabelText('Nombre')
  if (name !== undefined) {
    await user.clear(field)
    await user.click(field)
    await user.paste(name)
  }
  const query = (name ?? (field as HTMLInputElement).value).trim()
  // Si la búsqueda ya terminó sin resultados, la ficha se abrió sola y el botón no está.
  const button = screen.queryByRole('button', { name: `Crear «${query}» a mano` })
  if (button) await user.click(button)
  await screen.findByText('Tipo')
}
