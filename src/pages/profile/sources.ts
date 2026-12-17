import type { MeasurementSource } from '@/lib/profiles'

export const SOURCE_LABEL: Record<MeasurementSource, string> = {
  tanita: 'Tanita',
  renpho: 'RENPHO',
  manual: 'A mano',
  health_connect: 'Health Connect',
}
