import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { EMPTY_DRAFT } from '@/lib/mealEstimateDraft'
import { EatOutEstimate } from './EatOutEstimate'

const mocks = vi.hoisted(() => ({ copyText: vi.fn() }))
vi.mock('@/lib/supabase', () => ({ supabase: {} }))
vi.mock('@/lib/clipboard', () => ({ copyText: mocks.copyText }))

const onChange = vi.fn()
const ANSWER = '{"descripcion":"Arroz con bogavante","kcal":780,"protein":42,"carbs":90,"fat":25}'

function show(text = '') {
  return render(
    <EatOutEstimate
      householdId="h1"
      meal="dinner"
      name="Dani"
      asking="¿Qué comiste?"
      draft={{ ...EMPTY_DRAFT, text, panel: true }}
      onChange={onChange}
      size="normal"
      sizeLabel="Cuánto comió Dani fuera"
      hasMacros={false}
      onSize={vi.fn()}
    />,
  )
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.copyText.mockResolvedValue('copied')
})

describe('panel de la app de Gemini', () => {
  it('copia el prompt con la comida y el texto, y lo dice', async () => {
    show('Arroz con bogavante')
    await userEvent.click(screen.getByRole('button', { name: 'Copiar el prompt' }))
    expect(mocks.copyText.mock.calls[0][0]).toContain('Comida: cena. <comida>Arroz con bogavante</comida>')
    expect(mocks.copyText.mock.calls[0][0]).toContain('foto del plato')
    expect(await screen.findByRole('button', { name: 'Copiado' })).toBeInTheDocument()
  })

  it('sin texto, el prompt pide usar solo la foto', async () => {
    show()
    await userEvent.click(screen.getByRole('button', { name: 'Copiar el prompt' }))
    expect(mocks.copyText.mock.calls[0][0]).toContain('Sin texto, usa solo la foto')
  })

  it('sin portapapeles enseña el prompt para copiarlo a mano', async () => {
    mocks.copyText.mockResolvedValue('manual')
    show('Pizza')
    await userEvent.click(screen.getByRole('button', { name: 'Copiar el prompt' }))
    const prompt = await screen.findByRole('textbox', { name: 'Prompt para la app de Gemini de Dani' })
    expect((prompt as HTMLTextAreaElement).value).toContain('<comida>Pizza</comida>')
    expect(prompt).toHaveAttribute('readonly')
  })

  it('pegar una respuesta válida la aplica sola y rellena el texto vacío', async () => {
    show()
    await userEvent.click(screen.getByRole('textbox', { name: '3. Pega aquí su respuesta' }))
    await userEvent.paste(ANSWER)
    await waitFor(() => expect(onChange).toHaveBeenCalled())
    expect(onChange).toHaveBeenLastCalledWith({
      text: 'Arroz con bogavante',
      kcal: '780',
      protein: '42',
      carbs: '90',
      fat: '25',
      source: 'gemini_app',
      panel: false,
    })
  })

  it('con texto escrito, no lo pisa con la descripción', async () => {
    show('Mi texto')
    await userEvent.click(screen.getByRole('textbox', { name: '3. Pega aquí su respuesta' }))
    await userEvent.paste(ANSWER)
    expect(onChange).toHaveBeenLastCalledWith(expect.objectContaining({ text: 'Mi texto', source: 'gemini_app' }))
  })

  it('pegar algo no válido da un error en línea y no toca nada', async () => {
    show('Pizza')
    await userEvent.click(screen.getByRole('textbox', { name: '3. Pega aquí su respuesta' }))
    await userEvent.paste('No puedo ayudarte con eso')
    expect(await screen.findByRole('alert')).toHaveTextContent('No reconozco la respuesta')
    expect(onChange).not.toHaveBeenCalled()
  })

  it('«Volver» cierra el panel sin perder el texto', async () => {
    show('Pizza')
    await userEvent.click(screen.getByRole('button', { name: 'Volver' }))
    expect(onChange).toHaveBeenCalledWith({ ...EMPTY_DRAFT, text: 'Pizza', panel: false })
  })
})
