import { formatDecimal } from '@/lib/decimal'
import { BAND_LIMITS, FAT_KCAL_SHARE, MIN_CARBS_G, type Recommendation } from '@/lib/recommendedTarget'
import type { DailyTarget, TargetMode } from '@/lib/targets'

// #111: los pasos de «Cómo sale» (calorías → proteína → grasa → hidratos). Solo redactan lo que ya salió de `targetFor`.

export type StepOrigin = 'stage' | 'manual' | 'app'
export type Step = {
  name: 'Calorías' | 'Proteína' | 'Grasa' | 'Hidratos'
  value: string
  unit: 'kcal' | 'g'
  // Quién fija la cifra; sin origen = Recomendado sin etapa (todo lo calcula la app).
  origin?: StepOrigin
  tag?: 'Tope aplicado' | 'Suelo aplicado'
  text: string
  rows?: [string, string][]
}

export type StepsInput = {
  target: DailyTarget
  goalAdjustmentPct: number
  kcalCorrection?: number
  mode?: TargetMode
  recommendation?: Recommendation
  periodName?: string
  periodSetsProtein?: boolean
  periodSetsFat?: boolean
  proteinGPerKg: number
  fatGPerKg: number
}

const kcalText = (value: number): string => formatDecimal(value, 0)
const perKg = (value: number): string => formatDecimal(value, 2)

// «menos del 12 %», «12–20 %», «28 % o más»; el ritmo de cada banda es su centro ± 0,125 (la 4, ± 0,25).
function bandText(sex: Recommendation['sex'], band: 1 | 2 | 3 | 4): { fat: string; pace: string } {
  const [a, b, c] = BAND_LIMITS[sex]
  const fat = [`menos del ${a} %`, `${a}–${b} %`, `${b}–${c} %`, `${c} % o más`][band - 1]
  const pace = ['0,25–0,5', '0,5–0,75', '0,75–1', '0,75–1,25'][band - 1]
  return { fat: `banda ${fat}`, pace: `${pace} %/semana` }
}

function caloriesStep(input: StepsInput): Step {
  const { target, recommendation: rec, periodName, mode = 'manual', kcalCorrection = 0 } = input
  const step: Step = { name: 'Calorías', value: kcalText(target.kcal), unit: 'kcal', text: '' }
  const spent = kcalText(target.tdeeKcal)
  const correction =
    kcalCorrection === 0
      ? ''
      : ` Además, tu corrección ${kcalCorrection > 0 ? 'suma' : 'resta'} ${kcalText(Math.abs(kcalCorrection))} kcal.`

  if (periodName || mode === 'manual') {
    const pct = Number(input.goalAdjustmentPct.toFixed(1))
    const amount = `un ${formatDecimal(Math.abs(pct))} % ${pct < 0 ? 'menos' : 'más'}`
    const who = periodName ? 'La etapa pide' : 'Tu ajuste pide'
    step.origin = periodName ? 'stage' : 'manual'
    step.text =
      (pct === 0 ? `${who} comer lo mismo que gastas: unas ${spent} kcal al día.` : `${who} ${amount} de las ${spent} que gastas al día.`) + correction
    return step
  }

  // Lo que el cálculo quita (positivo) o suma (negativo), sin la corrección.
  const delta = target.tdeeKcal - (target.kcal - kcalCorrection)
  const has = (limit: Recommendation['limits'][number]) => rec?.limits.includes(limit) ?? false
  if (has('cap25') || has('capKcal') || has('surplusCap')) step.tag = 'Tope aplicado'
  if (has('bmr') || has('carbs')) step.tag = 'Suelo aplicado'
  if (!rec) {
    step.text = `Gastas unas ${spent} kcal al día.${correction}`
    return step
  }

  if (rec.goal === 'maintain') {
    step.text = `Gastas unas ${spent} al día y comes lo mismo, para mantener tu peso.${correction}`
    return step
  }
  if (has('underweight')) {
    step.text = `Gastas unas ${spent} al día y no quitamos nada: tu IMC está por debajo de 18,5.${correction}`
    return step
  }

  const gain = rec.goal === 'gain_muscle'
  let why = gain ? 'para ganar músculo poco a poco' : rec.band === null ? 'para ir a un ritmo prudente' : 'para perder grasa sin prisas'
  if (has('bmr')) why = `porque no bajamos de tu basal (${kcalText(target.bmrKcal)} kcal)`
  else if (has('carbs')) why = `menos de lo previsto, para dejarte al menos ${MIN_CARBS_G} g de hidratos`
  step.text =
    (Math.round(Math.abs(delta)) === 0
      ? `Gastas unas ${spent} al día y no quitamos nada${has('bmr') || has('carbs') ? `, ${why}` : ''}.`
      : `Gastas unas ${spent} al día y ${gain ? 'sumamos' : 'quitamos'} ${kcalText(Math.abs(delta))} ${why}.`) + correction

  const direction = gain ? 'más' : 'menos'
  const rows: [string, string][] = []
  if (gain) rows.push(['Ritmo para ganar', `${formatDecimal(rec.targetPacePct, 3)} %/semana`])
  else if (rec.band === null || rec.bodyFatPct === null) {
    rows.push(['Tu grasa corporal', 'Sin dato fiable'], ['Ritmo prudente', `${formatDecimal(rec.targetPacePct, 3)} %/semana`])
  } else {
    const band = bandText(rec.sex, rec.band)
    rows.push(['Tu grasa corporal', `${formatDecimal(rec.bodyFatPct)} % · ${band.fat}`], ['Ritmo para esa banda', band.pace])
  }
  rows.push([
    gain ? 'Ese ritmo pide' : rec.band === null ? 'Ese ritmo pide' : `El centro (${formatDecimal(rec.targetPacePct, 3)} %) pide`,
    `${kcalText(rec.wantedKcal)} kcal ${direction}`,
  ])
  if (has('cap25') || has('capKcal') || has('surplusCap')) {
    rows.push([gain ? 'Tope de subida' : 'Tope de recorte', `${kcalText(rec.capKcal)} kcal ${direction}`])
  }
  const pace = Math.abs(rec.pacePct)
  if (pace >= 0.005) rows.push(['Ritmo estimado', `${formatDecimal(pace, 2)} %/semana`])
  step.rows = rows
  return step
}

function proteinStep(input: StepsInput): Step {
  const { target, recommendation: rec, periodName, periodSetsProtein, mode = 'manual' } = input
  const step: Step = { name: 'Proteína', value: String(target.proteinG), unit: 'g', text: '' }
  const own = perKg(input.proteinGPerKg)
  if (periodName && periodSetsProtein) {
    step.origin = 'stage'
    step.text = `${own} g por kilo de peso, como marca la etapa.`
  } else if (mode === 'manual' || !rec) {
    step.origin = 'manual'
    step.text = `${own} g por kilo de peso: es tu valor de Manual.`
  } else {
    if (periodName) step.origin = 'app'
    const per = perKg(rec.proteinPerBasis)
    if (rec.proteinBasis === 'lean') step.text = `${per} g por kilo de masa magra, para conservar músculo.`
    else if (rec.proteinBasis === 'referenceWeight') step.text = `${per} g por kilo del peso que tendrías con un IMC de 25.`
    else if (rec.goal === 'lose_fat') step.text = `${per} g por kilo de peso, porque no sabemos tu masa magra.`
    else step.text = `${per} g por kilo de peso.`
  }
  step.text += ` Mínimo de referencia: ${target.proteinMinG} g.`
  return step
}

function fatStep(input: StepsInput): Step {
  const { target, recommendation: rec, periodName, periodSetsFat, mode = 'manual' } = input
  const step: Step = { name: 'Grasa', value: String(target.fatG), unit: 'g', text: '' }
  const own = perKg(input.fatGPerKg)
  if (periodName && periodSetsFat) {
    step.origin = 'stage'
    step.text = `${own} g por kilo de peso, como marca la etapa.`
  } else if (mode === 'manual' || !rec) {
    step.origin = 'manual'
    step.text = `${own} g por kilo de peso: es tu valor de Manual.`
  } else {
    if (periodName) step.origin = 'app'
    const share = `${Math.round(FAT_KCAL_SHARE * 100)} %`
    // Con etapa, la grasa heredada sale de las kcal del Recomendado, no de las de la etapa.
    const of = periodName ? `las ${kcalText(rec.kcal)} kcal que calcularía Táper sin la etapa` : 'las kcal'
    if (rec.limits.includes('fatFloor')) {
      step.tag = 'Suelo aplicado'
      const floor = rec.fatFloorBasis === 'lean' ? '1 g por kilo de masa magra' : '0,6 g por kilo de peso'
      step.text = `No bajamos de ${floor}; el ${share} de ${of} se quedaría en ${Math.round(rec.fatShareG)} g.`
    } else {
      step.text = periodName ? `El ${share} de ${of}.` : `El ${share} de las kcal del día.`
    }
  }
  return step
}

function carbsStep(input: StepsInput): Step {
  const { target, recommendation: rec, periodName, mode = 'manual' } = input
  const step: Step = { name: 'Hidratos', value: String(target.carbsG), unit: 'g', text: '' }
  if (periodName || mode === 'manual') step.origin = 'app'
  if (target.carbsClamped) step.text = 'No quedan kcal: la proteína y la grasa ya las cubren.'
  else {
    step.text = target.weightKg
      ? `Las kcal que quedan: ${formatDecimal(target.carbsG / target.weightKg)} g por kilo de peso.`
      : 'Las kcal que quedan.'
    if (!periodName && mode === 'recommended' && rec?.limits.includes('carbs')) step.tag = 'Suelo aplicado'
  }
  return step
}

export const targetSteps = (input: StepsInput): Step[] => [caloriesStep(input), proteinStep(input), fatStep(input), carbsStep(input)]
