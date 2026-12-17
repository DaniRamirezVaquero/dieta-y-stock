import type { MercadonaProduct } from '@/lib/mercadonaFormat'

export function makeProduct(id: string, name: string, extra: Partial<MercadonaProduct> = {}): MercadonaProduct {
  return {
    id,
    name,
    packaging: 'Tarrina',
    thumbnailUrl: null,
    sizeFormat: 'kg',
    unitSize: 0.24,
    totalUnits: null,
    unitName: null,
    packSize: null,
    drainedWeight: null,
    approx: false,
    isPack: false,
    ean: null,
    categoryId: null,
    ...extra,
  }
}
