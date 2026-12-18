import { describe, expect, it } from 'vitest'
import type { Measurement } from '@/lib/profiles'
import { daysWithPose, fitSize, groupByDay, measurementDetails, measurementSummary, nearestMeasurement, photoPath, photosSummary, type ProgressPhoto } from '@/lib/progressPhotos'

const photo = (takenOn: string, pose: ProgressPhoto['pose'], measurementId: string | null = null): ProgressPhoto => ({
  id: `${takenOn}-${pose}`,
  userId: 'u1',
  takenOn,
  pose,
  storagePath: photoPath('h1', 'u1', takenOn, pose),
  measurementId,
})
const measure = (measuredOn: string, over: Partial<Measurement> = {}): Measurement => ({
  id: measuredOn,
  userId: 'u1',
  measuredOn,
  source: 'tanita',
  weightKg: 77.6,
  bodyFatPct: 17.2,
  muscleMassKg: null,
  boneMassKg: null,
  waterPct: null,
  visceralFat: null,
  deviceBmrKcal: null,
  waistCm: 84.1,
  hipCm: null,
  chestCm: null,
  bicepsRightCm: null,
  bicepsLeftCm: null,
  quadRightCm: null,
  quadLeftCm: null,
  gluteCm: null,
  notes: null,
  ...over,
})

describe('ruta y tamaño', () => {
  it('la ruta es household/user/fecha/postura.jpg', () => {
    expect(photoPath('h1', 'u1', '2026-12-14', 'side')).toBe('h1/u1/2026-12-14/side.jpg')
  })

  it('reduce el lado largo a 1280 sin agrandar nunca', () => {
    expect(fitSize(4000, 3000)).toEqual({ width: 1280, height: 960 })
    expect(fitSize(3000, 4000)).toEqual({ width: 960, height: 1280 })
    expect(fitSize(800, 600)).toEqual({ width: 800, height: 600 })
    expect(fitSize(2560, 1280, 640)).toEqual({ width: 640, height: 320 })
  })
})

describe('vincular a las medidas más cercanas', () => {
  const data = [measure('2026-12-14'), measure('2026-11-30'), measure('2026-12-20')]
  it('el mismo día gana', () => {
    expect(nearestMeasurement(data, '2026-12-14')?.id).toBe('2026-12-14')
  })
  it('si no, la más cercana', () => {
    expect(nearestMeasurement(data, '2026-12-17')?.id).toBe('2026-12-14')
    expect(nearestMeasurement(data, '2026-12-19')?.id).toBe('2026-12-20')
  })
  it('a igualdad, la anterior a la foto', () => {
    expect(nearestMeasurement([measure('2026-12-10'), measure('2026-12-14')], '2026-12-12')?.id).toBe('2026-12-10')
  })
  it('no propone unas medidas de hace meses', () => {
    expect(nearestMeasurement(data, '2027-03-01')).toBeNull()
    expect(nearestMeasurement([], '2026-12-14')).toBeNull()
  })
})

describe('agrupar y resumir', () => {
  const photos = [photo('2026-11-30', 'back'), photo('2026-12-14', 'side', 'm1'), photo('2026-12-14', 'front'), photo('2026-11-30', 'front')]
  it('agrupa por día, del más nuevo al más antiguo y en orden de postura', () => {
    const sets = groupByDay(photos)
    expect(sets.map((set) => set.day)).toEqual(['2026-12-14', '2026-11-30'])
    expect(sets[0].photos.map((item) => item.pose)).toEqual(['front', 'side'])
    expect(sets[0].measurementId).toBe('m1')
    expect(sets[1].measurementId).toBeNull()
  })
  it('lista los días de una postura', () => {
    expect(daysWithPose(photos, 'front')).toEqual(['2026-12-14', '2026-11-30'])
    expect(daysWithPose(photos, 'back')).toEqual(['2026-11-30'])
  })
  it('cuenta fotos y revisiones', () => {
    expect(photosSummary(photos)).toBe('4 fotos en 2 revisiones')
    expect(photosSummary([photos[0]])).toBe('1 foto en 1 revisión')
  })
  it('resume las medidas con lo que traiga el conjunto', () => {
    expect(measurementSummary(measure('2026-12-14'))).toEqual(['77,6 kg', '17,2 %', 'cintura 84,1 cm'])
    expect(measurementSummary(measure('2026-12-14', { bodyFatPct: null, waistCm: null }))).toEqual(['77,6 kg'])
    expect(measurementSummary(null)).toEqual([])
    expect(measurementDetails(measure('2026-12-14', { chestCm: 104, bicepsLeftCm: 36.4 }))).toEqual(['77,6 kg', '17,2 %', 'cintura 84,1 cm', 'pecho 104 cm', 'bíceps I 36,4 cm'])
  })
})
