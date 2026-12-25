import { formatDecimal } from '@/lib/decimal'

type Input = { self: boolean; isToday: boolean; name: string; forecastG: number }

// La misma frase en la tarjeta de la comida y en «Pendientes»: de tú a quien mira, por su nombre a los demás.
export function proteinLowTitle({ self, isToday, name, forecastG }: Input): string {
  const day = isToday ? 'Hoy' : 'Ese día'
  return `${day} ${self ? 'vas a quedarte' : `${name} va a quedarse`} en ~${formatDecimal(forecastG, 0)} g de proteína`
}
