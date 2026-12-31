import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { describe, expect, it } from 'vitest'
import type { MealConfirmation } from '@/lib/mealLogs'
import { mealWeight } from '@/lib/dayPortions'
import { formatDecimal } from '@/lib/decimal'
import { buildDayView } from '@/lib/dayView'
import { DAY, DANIEL_PROFILE, LAURA_PROFILE, dayData } from '@/test/dayData'
import { addMacros } from '@/lib/nutrition'
import { FOODS, foodItem, makeDiet, option, slot } from '@/test/dayFixtures'
import { DaySummary } from './DaySummary'

const dayView = (extra = {}) =>
  buildDayView(
    dayData({
      profiles: [{ ...DANIEL_PROFILE, goalAdjustmentPct: -20, ...extra }, LAURA_PROFILE],
    }),
    DAY,
  )
const people = (extra = {}) => dayView(extra).people
// La línea de abajo de la tarjeta plegada: P, H y G van en `abbr`, así que se compara su texto entero.
const macroLines = (pattern: RegExp) =>
  screen.queryAllByText(
    (_, element) => element?.tagName === 'SPAN' && pattern.test(element.textContent ?? '') && element.children.length > 0,
  )
const EVE = new Date(new Date(`${DAY}T10:00:00`).getTime() - 24 * 60 * 60 * 1000)
const END_OF_DAY = new Date(`${DAY}T23:00:00`)
// La barra de kcal también dice «por debajo» a los lectores: la nota se busca entera.
const KCAL_NOTE = /^El día queda .+ kcal por debajo del objetivo$/
const PROTEIN_SHORT = { proteinGPerKg: 3.5 }

function setup(isToday: boolean, list = people(), confirmations: MealConfirmation[] = [], view = dayView(), now = END_OF_DAY) {
  render(
    <MemoryRouter>
      <DaySummary
        view={view}
        people={list}
        menu={view.menu}
        confirmations={confirmations}
        date={DAY}
        now={now}
        isToday={isToday}
      />
    </MemoryRouter>,
  )
}

describe('DaySummary', () => {
  it('hoy no pinta los avisos de la dieta (los lleva la fila flotante y «Pendientes»)', () => {
    setup(true, people(PROTEIN_SHORT))

    expect(screen.getAllByText(/comido 0 \/ [\d.]+ kcal/)).toHaveLength(2)
    expect(screen.queryByRole('button', { name: /^Falta proteína a / })).not.toBeInTheDocument()
    expect(screen.queryByText(/le faltan/)).not.toBeInTheDocument()
    expect(screen.queryByRole('status')).not.toBeInTheDocument()
  })

  it('en un día sin plan la barra empieza vacía y sin cebreada; en «Casa» mixto la otra conserva el plan', async () => {
    const away = (['breakfast', 'lunch', 'snack', 'dinner'] as const).map((meal) => ({ date: DAY, meal, userId: 'u1' }))
    const view = buildDayView(dayData({ plan: { choices: [], personChoices: [], away, batches: [] } }), DAY)
    setup(true, view.people, [], view)

    expect(screen.getAllByText(/comido 0 \//)).toHaveLength(2)
    expect(screen.getByText('día sin plan')).toBeInTheDocument()
    expect(screen.getAllByText(/^plan [\d.]+ kcal$/)).toHaveLength(1)
    // Solo la persona con plan lleva tramo cebreado en la barra de kcal.
    expect(document.querySelectorAll('[data-bar="plan"]')).toHaveLength(1)
    expect(screen.getAllByText(/comido 0 \/ [\d.]+ kcal/)).toHaveLength(2)
  })

  it('en un día futuro, una línea compacta contraída con el resumen de los avisos', () => {
    setup(false, people(PROTEIN_SHORT), [], dayView(), EVE)

    const toggle = screen.getByRole('button', { name: /^Falta proteína a / })
    expect(toggle).toHaveAttribute('aria-expanded', 'false')
    expect(toggle).toHaveClass('min-h-11', 'text-warning-foreground')
    expect(toggle.querySelector('.lucide-triangle-alert')).not.toBeNull()
    expect(toggle.querySelector('.lucide-chevron-down')).not.toHaveClass('rotate-180')
    expect(screen.queryByText(/le faltan/)).not.toBeInTheDocument()
  })

  it('despliega los avisos con el mismo texto, gira el chevron y conserva el foco en el mismo botón', async () => {
    const user = userEvent.setup()
    setup(false, people(PROTEIN_SHORT), [], dayView(), EVE)
    const toggle = screen.getByRole('button', { name: /^Falta proteína a / })

    await user.click(toggle)

    expect(screen.getByRole('button', { name: /^Falta proteína a / })).toBe(toggle)
    expect(toggle).toHaveFocus()
    expect(toggle).toHaveAttribute('aria-expanded', 'true')
    expect(toggle.querySelector('.lucide-chevron-down')).toHaveClass('rotate-180')
    const panel = document.getElementById(toggle.getAttribute('aria-controls') ?? '')
    expect(panel).toContainElement(screen.getAllByRole('listitem').at(-1)!)
    expect(panel).toHaveTextContent(/Ese día Daniel va a quedarse en ~\d+ g de proteína/)

    await user.click(toggle)
    expect(toggle).toHaveAttribute('aria-expanded', 'false')
    expect(toggle).toHaveFocus()
    expect(screen.queryByRole('status')).not.toBeInTheDocument()
  })

  it('sin avisos no sale la línea', () => {
    const covered = people(PROTEIN_SHORT).map((person) =>
      person.portions
        ? {
            ...person,
            portions: {
              ...person.portions,
              shortfall: { protein: 0, carbs: 0 },
              shortfallReason: { protein: null, carbs: null },
            },
          }
        : person,
    )
    setup(false, covered)

    expect(screen.queryByRole('button', { name: /^Falta proteína a / })).not.toBeInTheDocument()
  })

  describe('comidas sin registrar', () => {
    const log = (userId: string, status: 'unrecorded' | 'skipped') => ({
      userId,
      status,
      awaySize: null,
      macros: status === 'skipped' ? { kcal: 0, protein: 0, carbs: 0, fat: 0 } : null,
    })
    const done = (meal: MealConfirmation['meal'], logs: MealConfirmation['logs']): MealConfirmation => ({
      date: DAY,
      meal,
      missing: [],
      logs,
    })

    it('avisa a la persona que las tiene, y solo a ella', () => {
      const list = people()
      const [first, second] = list.map((person) => person.member.userId)
      setup(true, list, [
        done('lunch', [log(first, 'unrecorded'), log(second, 'skipped')]),
        done('dinner', [log(first, 'unrecorded')]),
      ])

      expect(screen.getAllByText('2 comidas sin registrar no cuentan')).toHaveLength(1)
    })

    it('en singular con una sola, y nada si no hay ninguna', () => {
      const list = people()
      setup(true, list, [done('lunch', [log(list[0].member.userId, 'unrecorded')])])

      expect(screen.getByText('1 comida sin registrar no cuenta')).toBeInTheDocument()
    })

    it('sin comidas sin registrar no dice nada', () => {
      setup(true, people(), [done('lunch', [log(people()[0].member.userId, 'skipped')])])

      expect(screen.queryByText(/sin registrar/)).not.toBeInTheDocument()
    })
  })

  describe('lo comido frente al objetivo', () => {
    const macros = { kcal: 600, protein: 40, carbs: 70, fat: 15 }
    const eat = (meal: MealConfirmation['meal'], userId: string, extra = {}): MealConfirmation => ({
      date: DAY,
      meal,
      missing: [],
      logs: [{ userId, status: 'eaten', awaySize: null, macros, ...extra }],
    })

    it('sin nada comido: «comido 0 / Y kcal», el plan debajo y sin macros', () => {
      const list = people()
      setup(true, list)

      const target = formatDecimal(list[0].portions?.target.kcal ?? 0, 0)
      const plan = formatDecimal(list[0].portions?.planned.kcal ?? 0, 0).replaceAll('.', '\\.')
      expect(screen.getAllByText(`comido 0 / ${target} kcal`).length).toBeGreaterThan(0)
      expect(macroLines(new RegExp(String.raw`^ ?P 0/[\d.]+ g H 0/[\d.]+ g G 0/[\d.]+ g plan ${plan} kcal$`)).length).toBeGreaterThan(0)
    })

    it('a la vista, lo comido en grande y el objetivo en pequeño, sin la palabra «comido»', async () => {
      const list = people()
      setup(true, list, [eat('lunch', list[0].member.userId)])
      const figure = document.querySelector('[data-kcal]') as HTMLElement
      expect(figure).toHaveClass('text-section')
      // La cifra cuenta desde cero al aparecer.
      await waitFor(() => expect(figure.textContent).toMatch(/^600 \/ [\d.]+ kcal$/))
      expect(figure.firstElementChild).toHaveClass('text-label', 'text-muted-foreground')
    })

    it('las letras P, H y G van en negrita y en tinta', () => {
      setup(true, people())
      for (const title of ['proteína', 'hidratos', 'grasa']) {
        expect(screen.getAllByTitle(title)[0]).toHaveClass('font-bold', 'text-foreground')
      }
    })

    it('una comida confirmada sube lo comido y saca los macros', () => {
      const list = people()
      setup(true, list, [eat('lunch', list[0].member.userId)])

      expect(screen.getByText(/comido 600 \//)).toBeInTheDocument()
      expect(macroLines(/^ ?P 40\/[\d.]+ g H 70\/[\d.]+ g G 15\/[\d.]+ g plan [\d.]+ kcal$/)).toHaveLength(1)
    })

    it('una «Fuera» copiosa cuenta ×1,5 y una «Sin registrar» no suma', () => {
      const list = people()
      const [first, second] = list.map((person) => person.member.userId)
      setup(true, list, [
        eat('lunch', first, {
          status: 'away',
          awaySize: 'heavy',
          macros: { kcal: 900, protein: 0, carbs: 0, fat: 0 },
        }),
        eat('dinner', second, { status: 'unrecorded', macros: null }),
      ])

      expect(screen.getByText(/comido 900 \//)).toBeInTheDocument()
      // La «Sin registrar» no suma y el total se dice como mínimo (issue #112).
      expect(screen.getByText(/comido al menos 0 \//)).toBeInTheDocument()
    })

    it('una comida libre suma su parte del objetivo desde su hora', () => {
      const diet = makeDiet('d1', '2026-10-26', [
        slot('breakfast', [option('Tostadas', [foodItem(FOODS.pan, 2, { name: 'tostada', grams: 30 })])]),
        slot('dinner', [], { isFree: true }),
      ])
      const view = buildDayView(dayData({ diets: [diet], dietsById: new Map([[diet.id, diet]]) }), DAY)

      setup(true, view.people, [], view, new Date(`${DAY}T20:00:00`))
      expect(screen.getAllByText(/comido 0 \//)).toHaveLength(2)
    })

    it('la comida libre pasada su hora sí cuenta', () => {
      const diet = makeDiet('d1', '2026-10-26', [
        slot('breakfast', [option('Tostadas', [foodItem(FOODS.pan, 2, { name: 'tostada', grams: 30 })])]),
        slot('dinner', [], { isFree: true }),
      ])
      const view = buildDayView(dayData({ diets: [diet], dietsById: new Map([[diet.id, diet]]) }), DAY)

      setup(true, view.people, [], view, END_OF_DAY)
      expect(screen.queryByText(/comido 0 \//)).not.toBeInTheDocument()
      expect(screen.getAllByText(/comido [1-9]/)).toHaveLength(2)
    })

    it('una libre marcada copiosa cuenta lo guardado y no suma además la normal', () => {
      const diet = makeDiet('d1', '2026-10-26', [slot('dinner', [], { isFree: true })])
      const view = buildDayView(dayData({ diets: [diet], dietsById: new Map([[diet.id, diet]]) }), DAY)
      const saved = { kcal: 2000, protein: 10, carbs: 10, fat: 10 }
      const marked: MealConfirmation = {
        date: DAY,
        meal: 'dinner',
        missing: [],
        logs: [{ userId: 'u1', status: 'free', awaySize: 'heavy', macros: saved }],
      }

      setup(true, view.people, [marked], view, END_OF_DAY)
      expect(screen.getByText(/comido 2\.000 \//)).toBeInTheDocument()
    })

    it('quien no tiene objetivo no tiene barra, ni «comido», ni plan', () => {
      const list = buildDayView(dayData({ profiles: [DANIEL_PROFILE] }), DAY).people
      setup(true, list, [eat('lunch', 'u2')])

      expect(screen.getByRole('link', { name: /./ })).toBeInTheDocument()
      expect(screen.getByText(/^Comido 600 kcal/)).toBeInTheDocument()
      expect(screen.getAllByText(/comido [\d.]+ \/ /)).toHaveLength(1)
    })
  })

  describe('macros desplegables', () => {
    const toggles = () => screen.getAllByRole('button', { expanded: false })
    // La primera persona con el objetivo y el plan que pida cada caso.
    type Figures = Partial<{ kcal: number; protein: number; carbs: number; fat: number }>
    const withFigures = (target: Figures, planned: Figures) =>
      people().map((item, index) =>
        item.portions && index === 0
          ? {
              ...item,
              portions: {
                ...item.portions,
                target: { kcal: 2000, protein: 140, carbs: 200, fat: 60, ...target },
                planned: { kcal: 2000, protein: 140, carbs: 200, fat: 60, ...planned },
              },
            }
          : item,
      )

    it('plegada: sin barras de macros y con aria-expanded', () => {
      setup(true)

      expect(toggles()).toHaveLength(2)
      expect(screen.queryByText('Proteína')).not.toBeInTheDocument()
    })

    // El borde izquierdo de la zona de cada barra abierta: kcal, proteína, hidratos, grasa y las kcal de la otra persona.
    const zoneStarts = () =>
      [...document.querySelectorAll<HTMLElement>('[data-bar="zone"]')].map((zone) => Math.round(parseFloat(zone.style.left)))

    it('la zona de proteína empieza algo antes que las demás, aunque el perfil tenga un mínimo menor', async () => {
      const user = userEvent.setup()
      const list = people()
      setup(true, list)

      await user.click(toggles()[0])

      expect(list[0].status.status === 'ready' && list[0].status.target.proteinMinG).toBeLessThan(
        list[0].status.status === 'ready' ? list[0].status.target.proteinG : 0,
      )
      expect(screen.queryByText(/Tu mínimo/)).not.toBeInTheDocument()
      expect(zoneStarts().slice(0, 4)).toEqual([76, 74, 76, 76])
    })

    it('un toque abre proteína, hidratos y grasa con comido / objetivo, y otro la cierra', async () => {
      const user = userEvent.setup()
      const list = people()
      setup(true, list)

      await user.click(toggles()[0])

      expect(screen.getByRole('button', { expanded: true })).toHaveFocus()
      const target = list[0].portions?.target
      for (const [label, grams] of [
        ['Proteína', target?.protein],
        ['Hidratos', target?.carbs],
        ['Grasa', target?.fat],
      ] as const) {
        expect(screen.getByText(label)).toBeInTheDocument()
        expect(screen.getByText(`0 / ${formatDecimal(grams ?? 0, 0)} g`)).toBeInTheDocument()
      }
      // Solo se abre la persona tocada.
      expect(toggles()).toHaveLength(1)

      await user.click(screen.getByRole('button', { expanded: true }))
      expect(screen.queryByText('Proteína')).not.toBeInTheDocument()
    })

    it('la proteína corta solo se lee en la barra: no hay avisos ni textos propios en el panel', async () => {
      const user = userEvent.setup()
      setup(true, withFigures({}, { protein: 125 }))

      await user.click(toggles()[0])

      expect(screen.queryByText(/^El plan da /)).not.toBeInTheDocument()
      expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    })

    it('hidratos y grasa cortos no avisan de nada si la proteína llega', async () => {
      const user = userEvent.setup()
      setup(true, withFigures({}, { carbs: 100, fat: 20 }))

      await user.click(toggles()[0])

      expect(screen.queryByText(/no llega/)).not.toBeInTheDocument()
      expect(screen.queryByText(KCAL_NOTE)).not.toBeInTheDocument()
      expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    })

    it.each([
      [true, 'El día queda 250 kcal por debajo del objetivo'],
      [false, 'El día queda 250 kcal por debajo del objetivo'],
    ])('con las kcal del plan cortas, una nota discreta en el panel (hoy: %s)', async (isToday, text) => {
      const user = userEvent.setup()
      setup(isToday, withFigures({}, { kcal: 1752 }))
      expect(screen.queryByText(KCAL_NOTE)).not.toBeInTheDocument()
      const toggle = toggles()[0]

      await user.click(toggle)

      const note = screen.getByText(text)
      expect(note).toHaveClass('text-muted-foreground', 'tabular-nums')
      expect(note.querySelector('svg')).toBeNull()
      expect(toggle).not.toContainElement(note)
      expect(document.getElementById(toggle.getAttribute('aria-controls') ?? '')).toContainElement(note)
    })

    it('dentro del 10 % no hay nota de kcal', async () => {
      const user = userEvent.setup()
      setup(true, withFigures({}, { kcal: 1850 }))

      await user.click(toggles()[0])

      expect(screen.queryByText(KCAL_NOTE)).not.toBeInTheDocument()
    })

    it('confirmar una comida con algo añadido no hace aparecer la nota de kcal', async () => {
      const user = userEvent.setup()
      const added = { kcal: 200, protein: 0, carbs: 0, fat: 0 }
      const list = withFigures({}, { kcal: 1700 }).map((item, index) => (index === 0 ? { ...item, addedMacros: { lunch: added } } : item))
      const confirmed: MealConfirmation = {
        date: DAY,
        meal: 'lunch',
        missing: [],
        logs: [{ userId: list[0].member.userId, status: 'eaten', awaySize: null, macros: addMacros(list[0].portions!.meals.lunch!.macros, added) }],
      }
      setup(true, list, [confirmed])

      await user.click(toggles()[0])

      expect(screen.queryByText(KCAL_NOTE)).not.toBeInTheDocument()
    })

    it('la parte de una comida libre no cuenta como hueco en las kcal', async () => {
      const user = userEvent.setup()
      const diet = makeDiet('d1', '2026-10-26', [
        slot('lunch', [option('Tostadas', [foodItem(FOODS.pan, 2, { name: 'tostada', grams: 30 })])]),
        slot('dinner', [], { isFree: true }),
      ])
      const view = buildDayView(dayData({ diets: [diet], dietsById: new Map([[diet.id, diet]]) }), DAY)
      // El almuerzo cubre justo su parte; la cena libre pone el resto.
      const list = view.people.map((item) => {
        if (!item.portions || !item.profile) return item
        const share = mealWeight('lunch', item.profile.lunchSharePct)
        const total = share + mealWeight('dinner', item.profile.lunchSharePct)
        const planned = { ...item.portions.target, kcal: (item.portions.target.kcal * share) / total }
        return { ...item, portions: { ...item.portions, meals: { lunch: { meal: 'lunch' as const, mains: [], macros: planned } }, planned } }
      })
      setup(true, list, [], view)

      await user.click(toggles()[0])

      expect(screen.queryByText(KCAL_NOTE)).not.toBeInTheDocument()
    })

    it('lo comido se ve en cada barra y pasarse no avisa', async () => {
      const user = userEvent.setup()
      const list = people()
      const first = list[0].member.userId
      const heavy = { kcal: 900, protein: 400, carbs: 70, fat: 15 }
      const meal: MealConfirmation = {
        date: DAY,
        meal: 'lunch',
        missing: [],
        logs: [{ userId: first, status: 'eaten', awaySize: null, macros: heavy }],
      }
      setup(true, list, [meal])

      await user.click(toggles()[0])

      expect(screen.getByText(/^400 \/ \d+ g$/)).toBeInTheDocument()
      expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    })
  })
})

describe('DaySummary: línea de tendencia (fase 43)', () => {
  const trend = { trendKg: 77.8, kgPerWeek: -0.32 }

  it('hoy enseña la tendencia y lleva a «Progreso» de esa persona', () => {
    const list = people().map((person, index) => (index === 0 ? { ...person, trend } : person))
    setup(true, list)

    const link = screen.getByRole('link', { name: /77,8 kg.*−0,3 kg\/sem.*Ver progreso/ })
    expect(link).toHaveAttribute('href', `/mas/progreso?persona=${list[0].member.userId}`)
    expect(screen.getAllByRole('link', { name: /Ver progreso/ })).toHaveLength(1)
  })

  it('sin ritmo fiable no sale, y en otro día tampoco', () => {
    setup(true)
    expect(screen.queryByRole('link', { name: /Ver progreso/ })).not.toBeInTheDocument()
  })

  it('no sale la de quien no comparte su progreso (#339)', () => {
    // Sin sesión en este test, nadie es «yo»: solo cuenta lo que comparte cada persona.
    const list = people().map((person) => ({ ...person, trend, member: { ...person.member, sharesProgress: false } }))
    setup(true, list)
    expect(screen.queryByRole('link', { name: /Ver progreso/ })).not.toBeInTheDocument()
  })

  it('en otro día no sale', () => {
    setup(false, people().map((person) => ({ ...person, trend })))
    expect(screen.queryByRole('link', { name: /Ver progreso/ })).not.toBeInTheDocument()
  })
})

describe('DaySummary: contador de proteína por comida (mejora 100)', () => {
  it('en Casa, una fila por persona con 4 puntos y texto accesible', () => {
    setup(true, people())
    expect(screen.getAllByText(/de 4 comidas con proteína suficiente/)).toHaveLength(2)
    expect(document.querySelectorAll('[data-protein-dot]')).toHaveLength(8)
    expect(screen.getAllByText('Proteína por comida')).toHaveLength(2)
  })

  it('confirmar una comida con proteína suficiente rellena su punto', () => {
    const list = people()
    const confirmed: MealConfirmation = {
      date: DAY,
      meal: 'lunch',
      missing: [],
      logs: [{ userId: list[0].member.userId, status: 'eaten', awaySize: null, macros: { kcal: 600, protein: 200, carbs: 0, fat: 0 } }],
    }
    setup(true, [list[0]], [confirmed])
    const dots = [...document.querySelectorAll('[data-protein-dot]')]
    expect(dots).toHaveLength(4)
    expect(dots[1]).toHaveAttribute('data-protein-dot', 'filled')
  })

  it('una comida a la mitad de su umbral deja media pelotita y el texto accesible lo distingue', () => {
    const list = people()
    const weightKg = list[0].status.status === 'ready' ? (list[0].status.target.weightKg ?? 80) : 80
    const confirmed: MealConfirmation = {
      date: DAY,
      meal: 'lunch',
      missing: [],
      // Almuerzo: umbral 0,4 g/kg; justo la mitad.
      logs: [{ userId: list[0].member.userId, status: 'eaten', awaySize: null, macros: { kcal: 300, protein: 0.2 * weightKg, carbs: 0, fat: 0 } }],
    }
    setup(true, [list[0]], [confirmed])
    const dots = [...document.querySelectorAll('[data-protein-dot]')]
    expect(dots[1]).toHaveAttribute('data-protein-dot', 'half')
    expect(screen.getByText(/a medias/)).toBeInTheDocument()
  })

  it('sin peso en el objetivo no sale la línea', () => {
    const list = people().map((person) =>
      person.status.status === 'ready'
        ? { ...person, status: { ...person.status, target: { ...person.status.target, weightKg: undefined } } }
        : person,
    )
    setup(true, list)
    expect(screen.queryByText('Proteína por comida')).not.toBeInTheDocument()
  })
})

describe('totales honestos (issue #112)', () => {
  const macros = { kcal: 400, protein: 20, carbs: 40, fat: 10 }
  const done = (meal: MealConfirmation['meal'], logs: MealConfirmation['logs']): MealConfirmation => ({
    date: DAY,
    meal,
    missing: [],
    logs,
  })

  it('con una fuera estimada y otra sin registrar: «≥» y la parte estimada, solo en esa persona', async () => {
    const list = people()
    const [first, second] = list.map((person) => person.member.userId)
    setup(true, list, [
      done('lunch', [{ userId: first, status: 'away', awaySize: 'normal', macros }]),
      done('dinner', [
        { userId: first, status: 'unrecorded', awaySize: null, macros: null },
        { userId: second, status: 'eaten', awaySize: null, macros },
      ]),
    ])

    expect(screen.getByText(/comido al menos 400 \//)).toBeInTheDocument()
    expect(screen.getByText('~400 kcal estimadas')).toBeInTheDocument()
    expect(screen.getAllByText(/kcal estimadas/)).toHaveLength(1)
    // Cada cifra cuenta por su cuenta al aparecer: hay que esperar a las dos, no solo a la primera.
    await waitFor(() => {
      const figures = [...document.querySelectorAll('[data-kcal]')].map((node) => node.textContent)
      expect(figures[0]).toMatch(/^≥ 400 \//)
      expect(figures[1]).toMatch(/^400 \//)
    })
  })

  it('día exacto y registrado: sin marcas', () => {
    const list = people()
    setup(true, list, [done('lunch', [{ userId: list[0].member.userId, status: 'eaten', awaySize: null, macros }])])

    expect(screen.queryByText(/kcal estimadas/)).not.toBeInTheDocument()
    expect(screen.queryByText(/≥/)).not.toBeInTheDocument()
    expect(screen.queryByText(/al menos/)).not.toBeInTheDocument()
  })
})

describe('DaySummary en «Casa»: plegado por persona', () => {
  const casa = (list = people(), confirmations: MealConfirmation[] = [], view = dayView()) =>
    render(
      <MemoryRouter>
        <DaySummary view={view} people={list} menu={view.menu} confirmations={confirmations} date={DAY} now={END_OF_DAY} isToday folded />
      </MemoryRouter>,
    )
  const toggle = (name: string) => screen.getByRole('button', { name: new RegExp(`^${name}`) })
  const withTrend = () =>
    people().map((person) => ({ ...person, trend: { trendKg: 78.4, kgPerWeek: -0.4 } }))

  it('plegado solo dice nombre, kcal, barra y proteína', () => {
    casa(withTrend())

    const button = toggle('Daniel')
    expect(button).toHaveAttribute('aria-expanded', 'false')
    expect(button).toHaveClass('min-h-11')
    expect(button).toHaveTextContent(/comido 0 \/ [\d.]+ kcal/)
    expect(button).toHaveTextContent(/Proteína\s*0 \/ \d+ g/)
    expect(button.querySelector('[data-bar]')).not.toBeNull()
    expect(screen.queryByText('Hidratos')).not.toBeInTheDocument()
    expect(screen.queryByText(/^Plan del día/)).not.toBeInTheDocument()
    expect(screen.queryByText('Proteína por comida')).not.toBeInTheDocument()
    expect(screen.queryByRole('link', { name: /Ver progreso/ })).not.toBeInTheDocument()
  })

  it('al tocar se despliega lo suyo, y solo lo suyo', async () => {
    const user = userEvent.setup()
    casa(withTrend())

    await user.click(toggle('Daniel'))

    expect(toggle('Daniel')).toHaveAttribute('aria-expanded', 'true')
    expect(toggle('Laura')).toHaveAttribute('aria-expanded', 'false')
    const panel = document.getElementById(toggle('Daniel').getAttribute('aria-controls') ?? '') as HTMLElement
    for (const text of ['Proteína', 'Hidratos', 'Grasa', 'Proteína por comida']) expect(panel).toHaveTextContent(text)
    expect(panel).toHaveTextContent(/Plan del día: [\d.]+ kcal/)
    expect(screen.getAllByRole('link', { name: /Ver progreso/ })).toHaveLength(1)
    // La proteína ya está en sus barras: la línea de la plegada no se repite.
    expect(toggle('Daniel')).not.toHaveTextContent('Proteína')

    await user.click(toggle('Daniel'))
    expect(screen.queryByText('Hidratos')).not.toBeInTheDocument()
  })

  it('las comidas sin registrar van dentro; quien no tiene objetivo se queda como estaba', async () => {
    const list = buildDayView(dayData({ profiles: [DANIEL_PROFILE] }), DAY).people
    const unrecorded: MealConfirmation = {
      date: DAY,
      meal: 'lunch',
      missing: [],
      logs: [{ userId: 'u1', status: 'unrecorded', awaySize: null, macros: null }],
    }
    casa(list, [unrecorded])

    expect(screen.queryByText('1 comida sin registrar no cuenta')).not.toBeInTheDocument()
    expect(screen.getAllByRole('button')).toHaveLength(1)
    await userEvent.click(toggle('Daniel'))
    expect(screen.getByText('1 comida sin registrar no cuenta')).toBeInTheDocument()
  })
})
