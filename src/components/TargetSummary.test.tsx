import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { addDays, todayISO } from '@/lib/dates'
import { recommendTarget } from '@/lib/recommendedTarget'
import type { DailyTarget } from '@/lib/targets'
import { ACTIVITY_UNAVAILABLE_TEXT, formulaTokens, insufficientText, staleActivityText, TargetBreakdown } from './TargetSummary'

const KATCH: DailyTarget = {
  weightKg: 80,
  kcal: 1928,
  proteinG: 160,
  proteinMinG: 128,
  fatG: 64,
  carbsG: 178,
  method: 'katch_mcardle',
  leanMassKg: 64,
  bmrKcal: 1752,
  tdeeKcal: 2410,
  carbsClamped: false,
  activity: { source: 'level' },
}


// El normalizador de Testing Library convierte el espacio duro en normal: se compara el texto exacto.

// «Cómo sale» llega plegado: casi todos los casos miran dentro, así que se despliega salvo que se pida lo contrario.
function breakdown(props: Partial<React.ComponentProps<typeof TargetBreakdown>> & { target: DailyTarget }, { open = true } = {}) {
  render(
    <MemoryRouter>
      <TargetBreakdown measuredOn="2026-10-24" activityLevel="light" goalAdjustmentPct={-20} proteinGPerKg={2} fatGPerKg={0.8} {...props} />
    </MemoryRouter>,
  )
  if (open) fireEvent.click(screen.getByRole('button', { name: /Cómo sale/ }))
}

const chips = () =>
  [...document.querySelectorAll('span.flex.flex-col.items-center')].map((node) => (node.textContent ?? '').replace(/\s+/g, ' '))

describe('TargetBreakdown', () => {
  // Las medidas de los casos son de octubre de 2026 y las fechas de otro año se escriben con el año: se fija «hoy».
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-11-01T12:00:00'))
  })
  afterEach(() => {
    vi.useRealTimers()
  })

  it('muestra el objetivo grande, los macros en columnas y la fórmula en fichas', () => {
    breakdown({ target: KATCH })

    // La etiqueta de la tarjeta y la de calorías, proteína y grasa.
    expect(screen.getAllByText('Manual')).toHaveLength(4)
    expect(chips()).toEqual(['1.752basal', '1,375actividad', "20 %manual", '1.928kcal'])
    // La medida es de 2026-10-24: la fecha se pinta con año si no es del año en curso, así que el año es opcional aquí.
    expect(
      screen.getByText(/Basal por tu masa magra de 64 kg: sale de tu peso de tendencia \(80 kg el 24 oct(?: 2026)?\) y del % de grasa del 24 oct(?: 2026)?\./),
    ).toBeInTheDocument()
    expect(screen.getByText(/manda la pauta de tu nutricionista/)).toBeInTheDocument()
    expect(screen.queryByRole('status')).not.toBeInTheDocument()
  })

  it('sin ajuste no hay ficha de objetivo', () => {
    breakdown({ target: KATCH, goalAdjustmentPct: 0 })
    expect(chips()).toEqual(['1.752basal', '1,375actividad', '1.928kcal'])
  })

  it('el ajuste positivo suma', () => {
    expect(formulaTokens({ target: KATCH, measuredOn: '2026-10-24', activityLevel: 'light', goalAdjustmentPct: 10, proteinGPerKg: 2, fatGPerKg: 0.8 }).map((token) => (token.kind === 'op' ? token.text : token.label))).toEqual(
      ['basal', '×', 'actividad', '+', 'manual', '=', 'kcal'],
    )
  })

  it('dice que la basal es estimada cuando no hay % de grasa', () => {
    breakdown({ goalAdjustmentPct: 0, target: { ...KATCH, method: 'mifflin_st_jeor', leanMassKg: null, bmrKcal: 1320 } })
    expect(screen.getByText(/Sin % de grasa: basal estimada con altura, edad y tu peso de tendencia/)).toBeInTheDocument()
  })

  it('con actividad medida: basal × digestión + kcal de actividad, y de cuántos días', () => {
    breakdown({
      goalAdjustmentPct: -15,
      target: { ...KATCH, bmrKcal: 1790, tdeeKcal: 2419, kcal: 2056, activity: { source: 'measured', activeKcal: 450, days: 6, discarded: 1, lastDay: todayISO() } },
    })
    expect(chips()).toEqual(['1.790basal', '1,1digestión', '450actividad', "15 %manual", '2.056kcal'])
    expect(screen.getByText(/Actividad: mediana de 6 días \(kcal totales − basal, 1 descartado por atípicos\)/)).toBeInTheDocument()
  })

  it('con el último dato de hace más de 3 días avisa de que hay que sincronizar; con uno fresco, no', () => {
    const measured = (lastDay: string) => ({ source: 'measured' as const, activeKcal: 450, days: 6, discarded: 0, lastDay })
    breakdown({ target: { ...KATCH, activity: measured(addDays(todayISO(), -6)) } })
    expect(screen.getByRole('status')).toHaveTextContent(staleActivityText(6))
    cleanup()
    breakdown({ target: { ...KATCH, activity: measured(addDays(todayISO(), -2)) } })
    expect(screen.queryByRole('status')).not.toBeInTheDocument()
  })

  it('con pocos días dice cuántos hay, cuántos hacen falta, el nivel y enlaza a Salud', () => {
    breakdown({ target: { ...KATCH, activity: { source: 'insufficient', days: 2, discarded: 0 } } })
    expect(screen.getByRole('status')).toHaveTextContent(insufficientText(2, 'Ligero'))
    expect(screen.getByRole('link', { name: 'Ver Salud' })).toHaveAttribute('href', '/mas/salud')
  })

  it('si la actividad no se pudo cargar lo dice', () => {
    breakdown({ target: { ...KATCH, activity: { source: 'unavailable' } } })
    expect(screen.getByRole('status')).toHaveTextContent(`${ACTIVITY_UNAVAILABLE_TEXT} «Ligero».`)
  })

  it('si la grasa es de otra medida, dice de qué fecha', () => {
    breakdown({ target: KATCH, bodyFatOn: '2026-10-20' })
    expect(screen.getByText(/el 24 oct(?: 2026)?\) y del % de grasa del 20 oct(?: 2026)?/)).toBeInTheDocument()
  })

  it('avisa cuando los hidratos se recortan', () => {
    breakdown({ goalAdjustmentPct: 10, target: { ...KATCH, carbsG: 0, carbsClamped: true } })
    expect(screen.getByRole('status')).toHaveTextContent('Los hidratos se quedan en 0 g')
  })
})

// #72: hombre de 30 años, 178 cm, 82 kg, actividad ligera y 18 % de grasa.
const CUT: DailyTarget = { ...KATCH, kcal: 2006, proteinG: 148, fatG: 67, carbsG: 203, weightKg: 82, leanMassKg: 67.2, bmrKcal: 1822, tdeeKcal: 2506 }
const CUT_REC = recommendTarget({ sex: 'male', goal: 'lose_fat', weightKg: 82, heightCm: 178, bodyFatPct: 18, bmrKcal: 1822.4, tdeeKcal: 2505.8 })

describe('TargetBreakdown en Recomendado y con avisos', () => {
  it('en Recomendado dice el ajuste, el ritmo, el tope y los avisos fijos', () => {
    breakdown({ target: CUT, mode: 'recommended', recommendation: CUT_REC, goalAdjustmentPct: CUT_REC.adjustmentPct })
    expect(screen.getByText('Recomendado')).toBeInTheDocument()
    expect(screen.getByText('−20 % sobre tu gasto · ritmo estimado 0,55 %/semana')).toBeInTheDocument()
    expect(chips()).toEqual(['1.822basal', '1,375actividad', '500tope', '2.006kcal'])
    expect(screen.getByText('Tope aplicado')).toBeInTheDocument()
    expect(screen.getByText('Suelo aplicado')).toBeInTheDocument()
    expect(screen.getByText('18 % · banda 12–20 %')).toBeInTheDocument()
    expect(screen.getByText(/usa Manual con un profesional/)).toHaveTextContent('bloques de 8–12 semanas')
    expect(screen.queryByText('Menos preciso')).not.toBeInTheDocument()
  })

  it('sin grasa fiable avisa de que es menos preciso y ofrece apuntar una medida', () => {
    const rec = recommendTarget({ sex: 'male', goal: 'lose_fat', weightKg: 82, heightCm: 178, bodyFatPct: null, bmrKcal: 1787.5, tdeeKcal: 2457.8 })
    breakdown({ target: CUT, mode: 'recommended', recommendation: rec, goalAdjustmentPct: rec.adjustmentPct, measurePath: '/mas/progreso' })
    expect(screen.getByText('Menos preciso')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Añadir una medida' })).toHaveAttribute('href', '/mas/progreso')
  })

  it('con etapa manda la pauta y dice hasta cuándo y con qué se vuelve', () => {
    breakdown({ target: CUT, mode: 'recommended', recommendation: CUT_REC, goalAdjustmentPct: -15, periodName: 'Definición', periodEndsOn: '2027-01-06', comparisonKcal: 2046 })
    expect(screen.getByText('Etapa «Definición»')).toBeInTheDocument()
    expect(screen.getByText('Manda la pauta de tu nutricionista: −15 % sobre tu gasto')).toBeInTheDocument()
    expect(screen.getByText(/^Ahora manda la etapa, hasta el 6 ene/)).toBeInTheDocument()
    expect(screen.getByText('Después vuelve tu perfil: unas 2.046 kcal.')).toBeInTheDocument()
  })

  it('una etapa sin fin no dice fecha', () => {
    breakdown({ target: CUT, periodName: 'Definición', periodEndsOn: null })
    expect(screen.getByText('Ahora manda la etapa')).toBeInTheDocument()
  })

  it('en Manual bajo el basal lo avisa, y los hidratos escasos también', () => {
    breakdown({ goalAdjustmentPct: -32, target: { ...CUT, kcal: 1704, carbsG: 114 } })
    expect(screen.getByText('Por debajo de tu basal.')).toBeInTheDocument()
    expect(screen.getByText('Pocos hidratos')).toBeInTheDocument()
  })

  it('con una etapa bajo el basal también lo avisa (#331)', () => {
    breakdown({ goalAdjustmentPct: -40, periodName: 'Definición', target: { ...CUT, kcal: 1665 } })
    expect(screen.getByText('Por debajo de tu basal.')).toBeInTheDocument()
    expect(screen.queryByText(/recorta menos/)).not.toBeInTheDocument()
  })

  it('«Cómo sale» llega plegado y se despliega con su botón', async () => {
    breakdown({ target: CUT }, { open: false })
    const button = screen.getByRole('button', { name: /Cómo sale/ })
    expect(button).toHaveAttribute('aria-expanded', 'false')
    expect(screen.queryByRole('heading', { name: 'Proteína' })).not.toBeInTheDocument()
    expect(chips()).toContain('2.006kcal')
    await userEvent.click(button)
    expect(button).toHaveAttribute('aria-expanded', 'true')
    expect(screen.getByRole('heading', { name: 'Proteína' })).toBeInTheDocument()
  })

  it('en Manual con poca grasa lo dice en una línea', () => {
    breakdown({ target: { ...CUT, fatG: 30 } })
    expect(screen.getByText(/La grasa baja del 20 %/)).toBeInTheDocument()
  })
})
