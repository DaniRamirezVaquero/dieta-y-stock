// Respuestas fijas para MERCADONA_FAKE=1 (E2E y desarrollo; solo con el Supabase local). Sin precios.
export const FAKE_EAN = '8480000123456'

export const FAKE_TREE = {
  results: [
    {
      id: 12,
      name: 'Carne',
      categories: [{ id: 38, name: 'Aves y pollo' }],
    },
    {
      id: 9,
      name: 'Conservas, caldos y cremas',
      categories: [{ id: 40, name: 'Atún y otro pescado en conserva' }],
    },
    {
      id: 21,
      name: 'Cuidado del hogar',
      categories: [{ id: 46, name: 'Papel higiénico y celulosa' }],
    },
    {
      id: 26,
      name: 'Limpieza y hogar',
      categories: [{ id: 47, name: 'Detergentes' }],
    },
  ],
}

const POLLO = {
  id: '2787',
  display_name: 'Filetes pechuga de pollo',
  packaging: 'Bandeja',
  published: true,
  price_instructions: { unit_size: 0.52, size_format: 'kg', approx_size: true, is_pack: false },
}
const POLLO_ENTERO = {
  id: '3724',
  display_name: 'Pechugas enteras de pollo',
  packaging: 'Bandeja',
  published: true,
  price_instructions: { unit_size: 0.58, size_format: 'kg', approx_size: true, is_pack: false },
}
const ATUN = {
  id: '18092',
  display_name: 'Atún claro natural',
  packaging: 'Pack-3',
  published: true,
  price_instructions: {
    is_pack: true, total_units: 3, unit_name: 'latas', pack_size: 0.06, unit_size: 0.24, drained_weight: 0.18, size_format: 'kg',
  },
}
const YOGUR = {
  id: '20221',
  display_name: 'Yogur natural',
  packaging: null,
  published: true,
  price_instructions: { is_pack: true, total_units: 6, unit_name: 'ud.', pack_size: 0.125, unit_size: 0.75, size_format: 'kg' },
}
const LECHE = {
  id: '10382',
  display_name: 'Leche entera',
  packaging: 'Brik',
  published: true,
  price_instructions: { unit_size: 1.0, size_format: 'l' },
}
const HUEVOS = {
  id: '30167',
  display_name: 'Huevos grandes L',
  packaging: 'Paquete',
  published: true,
  price_instructions: { unit_size: 24.0, size_format: 'ud' },
}

const PAPEL = {
  id: '5191',
  display_name: 'Papel higiénico doble rollo',
  packaging: 'Paquete',
  published: true,
  price_instructions: { unit_size: 12.0, size_format: 'ud', is_pack: true },
}
const DETERGENTE = {
  id: '9102',
  display_name: 'Detergente líquido',
  packaging: 'Botella',
  published: true,
  price_instructions: { unit_size: 2.0, size_format: 'l' },
}

// Respuesta de /categories/{id}/ por subcategoría.
export function fakeCategory(id: number): unknown {
  const products = id === 38 ? [POLLO, POLLO_ENTERO] : id === 46 ? [PAPEL] : id === 47 ? [DETERGENTE] : [ATUN, YOGUR, LECHE, HUEVOS]
  return { id, categories: [{ id, products }] }
}
