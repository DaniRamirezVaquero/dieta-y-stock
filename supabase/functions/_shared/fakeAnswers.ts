import type { ChunkKind } from './dietJsonSchemas.ts'

// Respuestas fijas del modo falso (GEMINI_FAKE=1) para E2E y desarrollo. Usan nombres del catálogo inicial.
export const FAKE_DISH = 'Lentejas estofadas de prueba'
// Plato que la semana usa y el índice no lista: lo pide el trozo final de complementos (fase 17).
export const FAKE_EXTRA_DISH = 'Crema de lentejas de prueba'

const ANSWERS: Record<ChunkKind, unknown> = {
  outline: { nombre: 'Dieta de prueba', semanas: 1, platos: [FAKE_DISH] },
  fixed: {
    comidas: [
      {
        comida: 'desayuno',
        semana: null,
        dia: null,
        libre: false,
        opciones: [
          {
            nombre: 'Tostada con tomate',
            texto: 'Pan integral con tomate a gusto',
            elementos: [
              {
                alimento: 'Pan integral',
                cantidad: 60,
                unidad: null,
                alternativas: [{ alimento: 'Pan de centeno', cantidad: 60, unidad: null }],
              },
              { alimento: 'Tomate', cantidad: null, unidad: null },
            ],
          },
        ],
      },
    ],
  },
  week: {
    comidas: [
      {
        comida: 'almuerzo',
        semana: 1,
        dia: 'lunes',
        libre: false,
        opciones: [{ nombre: 'Lentejas estofadas', texto: null, elementos: [{ plato: FAKE_DISH }] }],
      },
      {
        comida: 'cena',
        semana: 1,
        dia: 'lunes',
        libre: false,
        opciones: [{ nombre: 'Crema de lentejas', texto: null, elementos: [{ plato: FAKE_EXTRA_DISH }] }],
      },
      // «La cena del martes, igual que la del lunes».
      { comida: 'cena', semana: 1, dia: 'martes', libre: false, opciones: [], repite: { semana: 1, dia: 'lunes' } },
    ],
  },
  foods: {
    alimentos_nuevos: [
      {
        nombre: 'Kéfir',
        tipo: 'otro',
        kcal: 61,
        proteina: 3.3,
        hidratos: 4,
        grasa: 3.5,
        tienda: 'mercadona',
        ubicacion: 'nevera',
        basico: false,
        conservacion: 'semanal',
        tipo_principal: 'lacteo',
        unidades: [],
      },
    ],
  },
  dishes: {
    platos_nuevos: [
      {
        nombre: FAKE_DISH,
        apto_tanda: true,
        dias_nevera: 3,
        pasos: ['Sofríe la cebolla y la zanahoria.', 'Añade las lentejas y cubre con agua.', 'Cuece hasta que estén tiernas.'],
        ingredientes: [
          { alimento: 'Lentejas', papel: 'hidrato_principal', racion_min_g: 60, racion_max_g: 90 },
          { alimento: 'Zanahoria', papel: 'periferico', cantidad: 50, unidad: null, base: 'racion' },
          { alimento: 'Cebolla', papel: 'periferico', cantidad: 1, unidad: 'ud', base: 'tanda' },
          { alimento: 'Aceite de oliva virgen extra', papel: 'basico', cantidad: 1, unidad: 'cucharada', cuenta_kcal: true },
        ],
      },
      // Solo lo usa el trozo de complementos: el trozo `dishes` normal descarta lo que no pidió.
      {
        nombre: FAKE_EXTRA_DISH,
        apto_tanda: true,
        dias_nevera: 3,
        pasos: ['Cuece las lentejas con la zanahoria.', 'Tritura y salpimienta.'],
        ingredientes: [
          { alimento: 'Lentejas', papel: 'hidrato_principal', racion_min_g: 50, racion_max_g: 80 },
          { alimento: 'Zanahoria', papel: 'periferico', cantidad: 40, unidad: null, base: 'racion' },
        ],
      },
    ],
  },
}

export function answerForFake(kind: ChunkKind): string {
  return JSON.stringify(ANSWERS[kind])
}
