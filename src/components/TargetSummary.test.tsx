import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { describe, expect, it } from 'vitest'
import { addDays, todayISO } from '@/lib/dates'
import { recommendTarget } from '@/lib/recommendedTarget'
import type { DailyTarget } from '@/lib/targets'
import { ACTIVITY_UNAVAILABLE_TEXT, formulaTokens, insufficientText, staleActivityText, TargetBreakdown, TargetPanel } from './TargetSummary'

const KATCH: DailyTarget = {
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

const REC = recommendTarget({ sex: 'male', goal: 'lose_fat', weightKg: 80, heightCm: 180, bodyFatPct: 20, bmrKcal: 1752, tdeeKcal: 2410 })

function panel(status: Parameters<typeof TargetPanel>[0]['status']) {
  render(
    <MemoryRouter>
      <TargetPanel name="Daniel" person={1} status={status} href="/mas/perfil/u1" />
    </MemoryRouter>,
  )
}

describe('TargetPanel', () => {
  it('muestra kcal y macros cuando hay objetivo', () => {
    panel({ status: 'ready', target: KATCH, measuredOn: '2026-10-24', bodyFatOn: '2026-10-24', adjustmentPct: -20, kcalCorrection: 0, proteinGPerKg: 2, fatGPerKg: 0.8, mode: 'manual', recommendation: REC })

    expect(screen.getByRole('link', { name: /Daniel/ })).toHaveAttribute('href', '/mas/perfil/u1')
    expect(screen.getByText(/1\.928/)).toBeInTheDocument()
    expect(screen.getByText(/160 g/)).toBeInTheDocument()
    expect(screen.getByText(/178 g/)).toBeInTheDocument()
  })

  it('pide el perfil si falta', () => {
    panel({ status: 'missingProfile' })
    expect(screen.getByText('Falta el perfil')).toBeInTheDocument()
  })

  it('pide una medida si falta', () => {
    panel({ status: 'missingMeasurement' })
    expect(screen.getByText('Añade una medida')).toBeInTheDocument()
  })
})

// El normalizador de Testing Library convierte el espacio duro en normal: se compara el texto exacto.

function breakdown(props: Partial<React.ComponentProps<typeof TargetBreakdown>> & { target: DailyTarget }) {
  render(
    <MemoryRouter>
      <TargetBreakdown measuredOn="2026-10-24" activityLevel="light" goalAdjustmentPct={-20} proteinGPerKg={2} fatGPerKg={0.8} {...props} />
    </MemoryRouter>,
  )
}

const chips = () =>
  [...document.querySelectorAll('span.flex.flex-col.items-center')].map((node) => (node.textContent ?? '').replace(/\s+/g, ' '))

describe('TargetBreakdown', () => {
  it('muestra el objetivo grande, los macros en columnas y la fórmula en fichas', () => {
    breakdown({ target: KATCH })

    // La etiqueta de la tarjeta y la de calorías, proteína y grasa.
    expect(screen.getAllByText('Manual')).toHaveLength(4)
    expect(chips()).toEqual(['1.752basal', '1,375actividad', "20 %manual", '1.928kcal'])
    expect(screen.getByText('Basal por tu masa magra de 64 kg (medida del 24 oct).')).toBeInTheDocument()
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
    expect(screen.getByText(/Sin % de grasa: basal estimada con peso, altura y edad/)).toBeInTheDocument()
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
    expect(screen.getByText(/medida del 24 oct y % de grasa del 20 oct/)).toBeInTheDocument()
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

  it('con etapa manda la pauta y compara con el Recomendado', () => {
    breakdown({ target: CUT, mode: 'recommended', recommendation: CUT_REC, goalAdjustmentPct: -15, periodName: 'Definición', comparisonKcal: 2006 })
    expect(screen.getByText('Pauta · etapa «Definición»')).toBeInTheDocument()
    expect(screen.getByText('Manda la pauta de tu nutricionista: −15 % sobre tu gasto')).toBeInTheDocument()
    expect(screen.getByText('Sin la etapa, Táper calcularía')).toBeInTheDocument()
  })

  it('en Manual bajo el basal lo avisa, y los hidratos escasos también', () => {
    breakdown({ goalAdjustmentPct: -32, target: { ...CUT, kcal: 1704, carbsG: 114 } })
    expect(screen.getByText('Por debajo de tu basal.')).toBeInTheDocument()
    expect(screen.getByText('Pocos hidratos')).toBeInTheDocument()
  })

  it('«Cómo sale» se pliega con su botón y empieza plegado bajo el basal o con oferta', async () => {
    breakdown({ target: CUT })
    const button = screen.getByRole('button', { name: /Cómo sale/ })
    expect(button).toHaveAttribute('aria-expanded', 'true')
    await userEvent.click(button)
    expect(button).toHaveAttribute('aria-expanded', 'false')
    expect(screen.queryByRole('heading', { name: 'Proteína' })).not.toBeInTheDocument()
    expect(chips()).toContain('2.006kcal')
    cleanup()
    breakdown({ goalAdjustmentPct: -32, target: { ...CUT, kcal: 1704 } })
    expect(screen.getByRole('button', { name: /Cómo sale/ })).toHaveAttribute('aria-expanded', 'false')
    cleanup()
    breakdown({ target: CUT, offer: <p>oferta</p> })
    expect(screen.getByRole('button', { name: /Cómo sale/ })).toHaveAttribute('aria-expanded', 'false')
  })

  it('en Manual con poca grasa lo dice en una línea', () => {
    breakdown({ target: { ...CUT, fatG: 30 } })
    expect(screen.getByText(/La grasa baja del 20 %/)).toBeInTheDocument()
  })
})
