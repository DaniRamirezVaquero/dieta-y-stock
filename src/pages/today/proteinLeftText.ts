import { formatDecimal } from '@/lib/decimal'

// Lo que seguiría faltando hasta el objetivo de proteína, en gramos enteros.
export const leftText = (missingG: number): string =>
  Math.round(missingG) < 1 ? 'Ya no faltaría nada' : `Faltarían ${formatDecimal(missingG, 0)} g`
