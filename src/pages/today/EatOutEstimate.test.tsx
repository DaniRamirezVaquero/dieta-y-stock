import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { EMPTY_DRAFT, type EstimateDraft } from '@/lib/mealEstimateDraft'
import { EatOutEstimate } from './EatOutEstimate'

const mocks = vi.hoisted(() => ({ estimateMeal: vi.fn(), copyText: vi.fn() }))
vi.mock('@/lib/supabase', () => ({ supabase: {} }))
vi.mock('@/lib/mealEstimate', async (importOriginal) => ({ ...(await importOriginal<object>()), estimateMeal: mocks.estimateMeal }))
vi.mock('@/lib/clipboard', () => ({ copyText: mocks.copyText }))

const macros = { kcal: 1640, protein: 68, carbs: 142, fat: 86 }
const onSize = vi.fn()
const onDraft = vi.fn()

// Un contenedor con estado real, como en las pantallas.
function Harness({ initial = EMPTY_DRAFT, hasMacros }: { initial?: EstimateDraft; hasMacros?: boolean }) {
  const [draft, setDraft] = useState(initial)
  return (
    <EatOutEstimate
      householdId="h1"
      meal="lunch"
      name="Dani"
      asking="¿Qué comiste?"
      draft={draft}
      onChange={(next) => {
        onDraft(next)
        setDraft(next)
      }}
      size="normal"
      sizeLabel="Cuánto comió Dani fuera"
      hasMacros={hasMacros ?? draft.kcal !== ''}
      onSize={onSize}
    />
  )
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.copyText.mockResolvedValue('copied')
})

describe('EatOutEstimate', () => {
  it('sin texto, «Calcular» está apagado; los tamaños siguen', async () => {
    render(<Harness />)
    expect(screen.getByRole('button', { name: 'Calcular' })).toBeDisabled()
    expect(screen.getByText('o a ojo:')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Copiosa' }))
    expect(onSize).toHaveBeenCalledWith('heavy')
  })

  it('calcular bien rellena las cuatro cifras, el origen y «Volver a calcular»', async () => {
    mocks.estimateMeal.mockResolvedValue({ data: { macros }, error: null })
    render(<Harness />)
    await userEvent.type(screen.getByRole('textbox', { name: '¿Qué comiste?' }), '  Menú del día  ')
    await userEvent.click(screen.getByRole('button', { name: 'Calcular' }))
    expect(mocks.estimateMeal).toHaveBeenCalledWith('h1', 'lunch', 'Menú del día')
    expect(await screen.findByRole('textbox', { name: 'Kcal de Dani' })).toHaveValue('1640')
    expect(screen.getByRole('textbox', { name: 'Proteína en gramos de Dani' })).toHaveValue('68')
    expect(screen.getByText('Estimado con Gemini · puedes corregirlo')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Volver a calcular' })).toBeInTheDocument()
  })

  it('mientras calcula dice «Calculando…» y no deja pulsar', async () => {
    let resolve: (value: unknown) => void = () => {}
    mocks.estimateMeal.mockReturnValue(new Promise((done) => (resolve = done)))
    render(<Harness initial={{ ...EMPTY_DRAFT, text: 'Pizza' }} />)
    await userEvent.click(screen.getByRole('button', { name: 'Calcular' }))
    expect(screen.getByRole('button', { name: 'Calculando…' })).toBeDisabled()
    resolve({ data: { macros }, error: null })
    await screen.findByRole('textbox', { name: 'Kcal de Dani' })
  })

  it('si falla, enseña el error y «Copiar el prompt»; los tamaños siguen; cambiar el texto vuelve «Calcular»', async () => {
    mocks.estimateMeal.mockResolvedValue({ data: null, error: { message: 'Gemini no responde ahora.' } })
    render(<Harness initial={{ ...EMPTY_DRAFT, text: 'Ensalada César' }} />)
    await userEvent.click(screen.getByRole('button', { name: 'Calcular' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Gemini no responde ahora.')
    expect(screen.queryByRole('button', { name: 'Calcular' })).toBeNull()
    await userEvent.click(screen.getByRole('button', { name: 'Ligera' }))
    expect(onSize).toHaveBeenCalledWith('light')
    await userEvent.type(screen.getByRole('textbox', { name: '¿Qué comiste?' }), '!')
    expect(screen.queryByRole('alert')).toBeNull()
    expect(screen.getByRole('button', { name: 'Calcular' })).toBeEnabled()
  })

  it('«Copiar el prompt» copia con el texto y abre el panel de la app de Gemini', async () => {
    mocks.estimateMeal.mockResolvedValue({ data: null, error: { message: 'x' } })
    render(<Harness initial={{ ...EMPTY_DRAFT, text: 'Ensalada César' }} />)
    await userEvent.click(screen.getByRole('button', { name: 'Calcular' }))
    await userEvent.click(await screen.findByRole('button', { name: 'Copiar el prompt' }))
    await waitFor(() => expect(mocks.copyText).toHaveBeenCalled())
    expect(mocks.copyText.mock.calls[0][0]).toContain('<comida>Ensalada César</comida>')
    expect(screen.getByText('3. Pega aquí su respuesta')).toBeInTheDocument()
    expect(await screen.findByRole('button', { name: 'Copiado' })).toBeInTheDocument()
  })

  it('«Escribir las kcal» enseña los cuatro campos y un número tocado los deja «a mano»', async () => {
    render(<Harness />)
    await userEvent.click(screen.getByRole('button', { name: 'Escribir las kcal' }))
    expect(screen.getByText('Escrito a mano')).toBeInTheDocument()
    await userEvent.type(screen.getByRole('textbox', { name: 'Kcal de Dani' }), '650')
    expect(onDraft).toHaveBeenLastCalledWith(expect.objectContaining({ kcal: '650', source: 'manual' }))
  })

  it('corregir una cifra de Gemini pasa a «Escrito a mano»', async () => {
    mocks.estimateMeal.mockResolvedValue({ data: { macros }, error: null })
    render(<Harness initial={{ ...EMPTY_DRAFT, text: 'Pizza' }} />)
    await userEvent.click(screen.getByRole('button', { name: 'Calcular' }))
    await userEvent.type(await screen.findByRole('textbox', { name: 'Grasa en gramos de Dani' }), '1')
    expect(screen.getByText('Escrito a mano')).toBeInTheDocument()
  })

  it('con cifras los tamaños se atenúan y ninguno está elegido; «Quitar» los devuelve y conserva el texto', async () => {
    render(<Harness initial={{ ...EMPTY_DRAFT, text: 'Poke', kcal: '650', source: 'manual' }} />)
    for (const name of ['Ligera', 'Normal', 'Copiosa']) {
      expect(screen.getByRole('button', { name })).toHaveAttribute('aria-pressed', 'false')
    }
    await userEvent.click(screen.getByRole('button', { name: 'Quitar' }))
    expect(screen.queryByRole('textbox', { name: 'Kcal de Dani' })).toBeNull()
    expect(screen.getByRole('textbox', { name: '¿Qué comiste?' })).toHaveValue('Poke')
    expect(screen.getByRole('button', { name: 'Normal' })).toHaveAttribute('aria-pressed', 'true')
  })

  it('tocar un tamaño avisa para quitar la estimación', async () => {
    render(<Harness initial={{ ...EMPTY_DRAFT, text: 'Poke', kcal: '650', source: 'manual' }} />)
    await userEvent.click(screen.getByRole('button', { name: 'Copiosa' }))
    expect(onSize).toHaveBeenCalledWith('heavy')
  })
})
