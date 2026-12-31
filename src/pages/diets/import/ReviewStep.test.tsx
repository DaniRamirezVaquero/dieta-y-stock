import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { pickOption } from '@/test/pickOption'
import { buildImportDraft, type ImportDraft } from '@/lib/dietImport'
import { createMissingDishes } from '@/lib/dietMissingDishes'
import { createMissingFoods } from '@/lib/dietProblems'
import { newIngredientDraft } from '@/lib/dishes'
import { dietFileSchema } from '@/lib/dietSchema'
import { CATALOG, counter, dish } from '@/lib/dietTestKit'
import type { DietSummary } from '@/lib/diets'
import { ReviewStep } from './ReviewStep'
import type { FoodDataCardState } from './useFoodDataCard'

vi.mock('@/lib/supabase', () => ({ supabase: {} }))

type Json = Record<string, unknown>

const catalog = { ...CATALOG, dishes: [...CATALOG.dishes, dish('d-pavo', 'Pavo al horno')] }

function build(elementos: Json[], extra: Json = {}): ImportDraft {
  const file = dietFileSchema.parse({
    version: 1,
    semanas: 2,
    comidas: [
      { comida: 'desayuno', opciones: [{ nombre: 'Tostada', elementos: [{ alimento: 'Pan integral', cantidad: 60 }] }] },
      { comida: 'cena', semana: 1, dia: 'lunes', opciones: [{ nombre: 'A', elementos }] },
      { comida: 'almuerzo', semana: 2, dia: 'jueves', opciones: [{ nombre: 'B', elementos }] },
    ],
    ...extra,
  })
  return buildImportDraft(file, catalog, { today: '2026-11-02', hasPreviousDiet: false, newId: counter() })
}

const card = (proposed: string[] = [], accept = vi.fn()): FoodDataCardState =>
  ({
    state: { phase: 'idle' },
    blocked: false,
    available: true,
    cancel: vi.fn(),
    summary: null,
    proposed: new Set(proposed),
    searching: 0,
    ask: vi.fn(),
    apply: vi.fn(),
    accept,
  }) as unknown as FoodDataCardState

type HarnessProps = {
  initial: ImportDraft
  diets?: DietSummary[]
  foodData?: FoodDataCardState
  focusId?: string | null
  onSave?: () => void
  onSaveProposed?: () => void
  hiddenChoices?: number
}

function Harness({ initial, diets = [], foodData = card(), focusId = null, onSave = vi.fn(), onSaveProposed = vi.fn(), hiddenChoices }: HarnessProps) {
  const [draft, setDraft] = useState(initial)
  return (
    <ReviewStep
      draft={draft}
      catalog={catalog}
      diets={diets}
      hiddenChoices={hiddenChoices}
      onChange={setDraft}
      onEditDish={vi.fn()}
      onEditFood={vi.fn()}
      onBack={vi.fn()}
      onSave={onSave}
      onSaveProposed={onSaveProposed}
      saving={false}
      error={null}
      errorId="err"
      foodData={foodData}
      focusId={focusId}
    />
  )
}

const otherDiet = (startsOn: string): DietSummary => ({ id: 'x', name: 'Otra', startsOn, firstMeal: 'breakfast', rotationWeeks: 1, weekShifts: [] })

describe('ReviewStep', () => {
  beforeEach(() => {
    window.scrollTo = vi.fn()
    Element.prototype.scrollIntoView = vi.fn()
  })

  it.each([
    [1, 'Hay 1 comida ya elegida en Plan que pasará a esta dieta: esa elección dejará de verse.'],
    [3, 'Hay 3 comidas ya elegidas en Plan que pasarán a esta dieta: esas elecciones dejarán de verse.'],
  ])('avisa de %i comidas elegidas en Plan sin bloquear el guardado', (count, text) => {
    render(<Harness initial={build([{ alimento: 'Pechuga de pollo', cantidad: 100 }])} hiddenChoices={count} />)
    expect(screen.getByText(text)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Guardar y dejar las opciones propuestas' })).toBeEnabled()
    expect(screen.getByRole('button', { name: 'Guardar y elegir las opciones' })).toBeEnabled()
  })

  describe('resumen de pendientes', () => {
    it('sin pendientes dice que todo está listo y el botón no lleva cuenta', () => {
      render(<Harness initial={build([{ alimento: 'Pechuga de pollo', cantidad: 100 }])} />)
      expect(screen.getByText('Todo listo para guardar')).toBeInTheDocument()
      expect(screen.getByRole('button', { name: 'Guardar y elegir las opciones' })).toBeInTheDocument()
      expect(screen.queryByText(/faltan/i)).not.toBeInTheDocument()
    })

    it('sin pendientes, el principal deja las opciones propuestas y el secundario las elige', async () => {
      const onSave = vi.fn()
      const onSaveProposed = vi.fn()
      render(<Harness initial={build([{ alimento: 'Pechuga de pollo', cantidad: 100 }])} onSave={onSave} onSaveProposed={onSaveProposed} />)
      await userEvent.click(screen.getByRole('button', { name: 'Guardar y dejar las opciones propuestas' }))
      expect(onSaveProposed).toHaveBeenCalledTimes(1)
      await userEvent.click(screen.getByRole('button', { name: 'Guardar y elegir las opciones' }))
      expect(onSave).toHaveBeenCalledTimes(1)
    })

    it('con pendientes los dos guardados están desactivados', () => {
      const draft = createMissingFoods(build([{ alimento: 'Kéfir', cantidad: 100 }]), catalog, counter('f'))
      render(<Harness initial={draft} />)
      expect(screen.getByRole('button', { name: 'Guardar y dejar las opciones propuestas' })).toBeDisabled()
      expect(screen.getByRole('button', { name: 'Guardar y elegir las opciones' })).toBeDisabled()
    })

    it('una píldora por sección que baja a ella y la enfoca', async () => {
      const draft = createMissingFoods(createMissingDishes(build([{ plato: 'Misterio' }, { alimento: 'Kéfir', cantidad: 100 }]), catalog, counter('d')), catalog, counter('f'))
      render(<Harness initial={draft} diets={[otherDiet(draft.startsOn)]} />)

      expect(screen.getByText('Te faltan 3 cosas antes de guardar')).toBeInTheDocument()
      await userEvent.click(screen.getByRole('button', { name: 'Ir a: 1 alimento sin datos' }))
      expect(Element.prototype.scrollIntoView).toHaveBeenCalled()
      const foods = document.getElementById('diet-new-foods')
      expect(foods).toHaveFocus()
      expect(foods?.className).toContain('ring-2')

      await userEvent.click(screen.getByRole('button', { name: 'Ir a: 1 plato por completar' }))
      expect(document.getElementById('diet-new-dishes')).toHaveFocus()
      await userEvent.click(screen.getByRole('button', { name: 'Ir a: Fecha de inicio' }))
      expect(document.getElementById('diet-validity')).toHaveFocus()
    })
  })

  it('la fecha de inicio igual a la de otra dieta da error en línea', async () => {
    const draft = build([{ alimento: 'Pechuga de pollo', cantidad: 100 }])
    render(<Harness initial={draft} diets={[otherDiet(draft.startsOn)]} />)
    const field = screen.getByLabelText('Empieza el')
    expect(field).toBeInvalid()
    expect(screen.getByText('Ya hay otra dieta que empieza ese día. Elige otra fecha.')).toBeInTheDocument()
    await userEvent.clear(field)
    await userEvent.type(field, '2030-01-07')
    expect(screen.queryByText(/Ya hay otra dieta/)).not.toBeInTheDocument()
    expect(screen.getByText('Todo listo para guardar')).toBeInTheDocument()
  })

  describe('vista previa del menú', () => {
    it('llega plegada con su resumen y se abre semana → día → comida → opciones', async () => {
      render(<Harness initial={build([{ alimento: 'Pechuga de pollo', cantidad: 100 }])} />)
      expect(screen.getByRole('button', { name: /Ver el menú/ })).toHaveTextContent('2 semanas · 3 comidas al día · 3 opciones')
      expect(screen.queryByText('Tostada')).not.toBeInTheDocument()

      await userEvent.click(screen.getByRole('button', { name: /Ver el menú/ }))
      // La semana 1 llega abierta; la 2, no.
      expect(screen.getByRole('button', { name: 'Semana 1' })).toHaveAttribute('aria-expanded', 'true')
      expect(screen.getByRole('button', { name: 'Semana 2' })).toHaveAttribute('aria-expanded', 'false')
      await userEvent.click(screen.getByRole('button', { name: 'Lunes' }))
      const menu = within(document.getElementById('diet-menu-preview')!)
      expect(menu.getByText('Tostada')).toBeInTheDocument()
      expect(menu.getByText('Cena')).toBeInTheDocument()
      expect(menu.getByText('Pechuga de pollo 100 g')).toBeInTheDocument()
    })
  })

  describe('«Para resolver»', () => {
    it('dice dónde aparece, sugiere lo parecido y se resuelve con un toque', async () => {
      const draft = build([{ plato: 'Pavo horno limón' }])
      render(<Harness initial={draft} />)
      const panel = screen.getByRole('region', { name: /Para resolver/ })
      expect(within(panel).getByText('«Pavo horno limón»')).toBeInTheDocument()
      expect(within(panel).getByText('Sale en semana 1 · lunes · cena, y en 1 sitio más')).toBeInTheDocument()
      expect(within(panel).getByText('Pavo al horno')).toBeInTheDocument()

      await userEvent.click(within(panel).getByRole('button', { name: 'Usar «Pavo al horno»' }))
      expect(screen.queryByRole('region', { name: /Para resolver/ })).not.toBeInTheDocument()
    })

    it('sin parecido lo dice, y «Crear nuevo» está en el propio desplegable', async () => {
      render(<Harness initial={build([{ plato: 'Zzz' }])} />)
      expect(screen.getByText('No se parece a nada de tu biblioteca.')).toBeInTheDocument()

      await pickOption(screen.getByLabelText('Plato «Zzz»'), 'Crear «Zzz» nuevo')

      expect(screen.queryByRole('region', { name: /Para resolver/ })).not.toBeInTheDocument()
      expect(screen.getByText('Platos nuevos (1)')).toBeInTheDocument()
      expect(screen.getByRole('button', { name: /Zzz/ })).toBeInTheDocument()
    })
  })

  describe('platos nuevos', () => {
    it('«Por revisar» primero y los listos plegados detrás de un botón', async () => {
      const base = createMissingDishes(build([{ plato: 'Misterio' }]), catalog, counter('d'))
      const ready = {
        ...base.newDishes[0],
        draft: { ...base.newDishes[0].draft, id: 'listo', name: 'Plato listo', ingredients: [{ ...newIngredientDraft(), foodId: 'f-pollo', role: 'peripheral' as const, amount: '150' }] },
      }
      const draft: ImportDraft = {
        ...base,
        newDishes: [...base.newDishes, ready],
        slots: base.slots.map((slot) => ({
          ...slot,
          options: slot.options.map((option) => ({ ...option, items: [...option.items, { key: 'x', target: { kind: 'dish', id: 'listo' }, amount: null, unitName: null, altGroup: null, selected: true }] })),
        })),
      }
      render(<Harness initial={draft} />)
      expect(screen.getByText('Por revisar (1)')).toBeInTheDocument()
      expect(screen.getByText('Platos nuevos (2)')).toBeInTheDocument()
      expect(screen.queryByRole('button', { name: /Plato listo/ })).not.toBeInTheDocument()

      await userEvent.click(screen.getByRole('button', { name: 'Ver el listo' }))
      expect(screen.getByRole('button', { name: /Plato listo/ })).toBeInTheDocument()
    })
  })

  it('«Aceptar los propuestos (N)» está en la sección de alimentos, no en la barra', async () => {
    const draft = createMissingFoods(build([{ alimento: 'Kéfir', cantidad: 100 }]), catalog, counter('f'))
    const accept = vi.fn()
    render(<Harness initial={draft} foodData={card([draft.newFoods[0].id], accept)} />)
    const button = screen.getByRole('button', { name: 'Aceptar los propuestos (1)' })
    expect(button.closest('#diet-new-foods')).not.toBeNull()
    expect(button.closest('[data-save-bar]')).toBeNull()

    await userEvent.click(button)
    expect(accept).toHaveBeenCalledOnce()
    expect(screen.getByText('Aceptados 1 alimento propuesto.')).toBeInTheDocument()
  })

  describe('«Así queda»', () => {
    it('junta lo informativo plegado y dice dónde se cambia cada cosa', async () => {
      const draft = build([{ plato: 'Lentejas con verduras' }])
      render(<Harness initial={{ ...draft, grouped: [{ generic: 'Fruta', from: ['Manzana'] }] }} />)
      const toggle = screen.getByRole('button', { name: /Así queda/ })
      expect(toggle).toHaveTextContent('Genéricos')
      expect(screen.queryByText(/Juntado en un genérico/)).not.toBeInTheDocument()

      await userEvent.click(toggle)
      expect(screen.getByRole('heading', { name: 'Juntado en un genérico (1)' })).toBeInTheDocument()
      expect(screen.getByText(/vuelve a importar antes de guardar/)).toBeInTheDocument()
      expect(screen.getByRole('heading', { name: 'Comidas' })).toBeInTheDocument()
    })
  })
})

describe('ReviewStep: vigencia (mejora 63)', () => {
  const draft = () => build([{ alimento: 'Pan integral', cantidad: 60 }])

  it('explica con fecha y comida desde cuándo vale, al momento', async () => {
    render(<Harness initial={draft()} />)
    expect(screen.getByText('Empieza el lunes 2 en el desayuno.')).toBeInTheDocument()
    await userEvent.selectOptions(screen.getByLabelText('Primera comida'), 'Cena')
    expect(screen.getByText('Empieza el lunes 2 en la cena.')).toBeInTheDocument()
  })

  it('avisa al bajar las semanas, sin bloquear, y rehace el nombre propuesto', async () => {
    render(<Harness initial={draft()} />)
    expect(screen.getByLabelText('Nombre')).toHaveValue('Dieta 2 nov – 15 nov')
    const weeks = screen.getByRole('group', { name: 'Semanas' })
    await userEvent.click(within(weeks).getByRole('button', { name: '1' }))
    expect(screen.getByText('La dieta trae 2 semanas; con 1, la semana 2 no se usará.')).toBeInTheDocument()
    expect(screen.getByLabelText('Nombre')).toHaveValue('Dieta 2 nov – 8 nov')
    await userEvent.click(within(weeks).getByRole('button', { name: '2' }))
    expect(screen.queryByText(/La dieta trae/)).not.toBeInTheDocument()
  })
})
