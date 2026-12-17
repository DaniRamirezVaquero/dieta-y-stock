// Margen de error del objetivo: la fórmula del gasto, las etiquetas y las raciones bailan, así que una
// diferencia de este tamaño no significa nada.
export const TARGET_TOLERANCE_PCT = 5

export type TargetFit = 'below' | 'within' | 'above'

// Se compara el porcentaje redondeado: un +5,3 % sigue contando como el 5 % del margen.
export function targetFit(value: number, target: number, tolerancePct = TARGET_TOLERANCE_PCT): TargetFit {
  const offPct = Math.round((Math.abs(value - target) / target) * 100)
  if (offPct <= tolerancePct) return 'within'
  return value < target ? 'below' : 'above'
}

// En la proteína el margen por debajo es algo más ancho: el plan se calcula para rondar el objetivo y redondear las
// raciones lo deja un poco corto. Es donde empieza la zona de su barra y por debajo de lo que saltan sus avisos.
export const PROTEIN_BELOW_TARGET_PCT = 8

// Proteína por debajo de su margen: lo que ya pide ayuda, no un par de gramos de desvío.
export const belowProteinTarget = (value: number, target: number): boolean =>
  targetFit(value, target, PROTEIN_BELOW_TARGET_PCT) === 'below'
