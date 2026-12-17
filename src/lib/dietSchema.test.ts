import { describe, expect, it } from 'vitest'
import fixture from '@/test/fixtures/dieta-ejemplo.json'
import { dietChunkSchema, extractJson, formatIssue, parseDietJson, parseDietText } from './dietSchema'

type Json = Record<string, unknown>
const clone = (): Json => structuredClone(fixture) as Json

// Dieta mínima con un único bloque; `slot` pisa campos del bloque.
function minimal(slot: Json = {}, extra: Json = {}): string {
  return JSON.stringify({
    version: 1,
    semanas: 2,
    comidas: [
      {
        comida: 'cena',
        semana: 1,
        dia: 'lunes',
        opciones: [{ nombre: 'Pan', elementos: [{ alimento: 'Pan integral', cantidad: 1, unidad: 'tostada' }] }],
        ...slot,
      },
    ],
    ...extra,
  })
}

function errorsOf(raw: string): string[] {
  const result = parseDietText(raw)
  if (result.ok) throw new Error('se esperaba un error')
  return result.errors
}

describe('parseDietText', () => {
  it('acepta la dieta de ejemplo', () => {
    const result = parseDietText(JSON.stringify(fixture))
    expect(result.ok).toBe(true)
    if (result.ok) {
      expect(result.file.comidas).toHaveLength(31)
      expect(result.file.nombre).toBe('Dieta de ejemplo')
    }
  })

  it('acepta el JSON dentro de vallas y con texto alrededor', () => {
    const raw = `Aquí tienes:\n\`\`\`json\n${JSON.stringify(fixture)}\n\`\`\`\nCualquier cosa me dices.`
    expect(parseDietText(raw).ok).toBe(true)
  })

  it('da mensajes propios para vacío, roto y gigante', () => {
    expect(errorsOf('  ')).toEqual(['Pega el JSON que te ha dado la IA.'])
    expect(errorsOf('{')[0]).toContain('No es un JSON válido')
    expect(errorsOf('x'.repeat(200_001))[0]).toContain('demasiado largo')
  })

  it('tolera acentos, mayúsculas y espacios en los enums', () => {
    const result = parseDietText(minimal({ comida: 'Media Mañana', dia: 'Miércoles' }))
    expect(result.ok).toBe(true)
    if (result.ok) {
      expect(result.file.comidas[0].comida).toBe('media_manana')
      expect(result.file.comidas[0].dia).toBe('miercoles')
    }
  })

  it('tolera la coma decimal en las cantidades', () => {
    const slot = { opciones: [{ nombre: 'A', elementos: [{ alimento: 'Aceite', cantidad: '1,5', unidad: 'cucharada' }] }] }
    const result = parseDietText(minimal(slot))
    expect(result.ok && result.file.comidas[0].opciones[0].elementos[0].cantidad).toBe(1.5)
  })

  it('rellena semana, día y cantidad ausentes con null', () => {
    const slot = { semana: undefined, dia: undefined, opciones: [{ nombre: 'A', elementos: [{ alimento: 'Tomate' }] }] }
    const result = parseDietText(minimal(slot))
    expect(result.ok).toBe(true)
    if (result.ok) {
      const first = result.file.comidas[0]
      expect([first.semana, first.dia, first.opciones[0].elementos[0].cantidad]).toEqual([null, null, null])
    }
  })

  it('rechaza otra versión', () => {
    const doc = { ...clone(), version: 2 }
    expect(errorsOf(JSON.stringify(doc)).length).toBeGreaterThan(0)
  })

  it('rechaza una semana sin día', () => {
    expect(errorsOf(minimal({ dia: null }))).toContain('Comida 1 › dia: La semana y el día van juntos: pon los dos o ninguno.')
  })

  it('rechaza una semana mayor que las semanas de la dieta', () => {
    const errors = errorsOf(minimal({ semana: 2 }, { semanas: 1 }))
    expect(errors[0]).toContain('Comida 1 › semana')
  })

  it('acepta 3 y 4 semanas, también como texto, y rechaza 0, 5 y decimales', () => {
    for (const weeks of [3, 4, '3']) {
      const result = parseDietText(minimal({ semana: 3 }, { semanas: weeks }))
      expect(result.ok && result.file.semanas).toBe(Number(weeks))
    }
    for (const weeks of [0, 5, 2.5]) {
      expect(errorsOf(minimal({ semana: 1 }, { semanas: weeks }))).toEqual([
        'La semana tiene que ser un número de 1 a 4.',
      ])
    }
  })

  it('rechaza una semana mayor que las semanas, también con 3', () => {
    expect(errorsOf(minimal({ semana: 4 }, { semanas: 3 }))).toEqual([
      'Comida 1 › semana: La dieta tiene 3 semanas: esta comida es de la semana 4.',
    ])
  })

  it('rechaza bloques repetidos', () => {
    const slot = JSON.parse(minimal()).comidas[0]
    const raw = JSON.stringify({ version: 1, semanas: 2, comidas: [slot, slot] })
    expect(errorsOf(raw)).toContain('Comida 2: Esta comida está repetida.')
  })

  describe('bloques que repiten otro', () => {
    const repite = { semana: 1, dia: 'Sábado' }
    const repeated = (slot: Json = {}) => minimal({ semana: 2, dia: 'sabado', opciones: [], repite, ...slot })

    it('valen sin opciones; sin «repite» queda null', () => {
      const result = parseDietText(repeated())
      expect(result.ok && result.file.comidas[0].repite).toEqual({ semana: 1, dia: 'sabado' })
      const plain = parseDietText(minimal())
      expect(plain.ok && plain.file.comidas[0].repite).toBeNull()
    })

    it('no exige que el original exista', () => {
      expect(parseDietText(repeated({ repite: { semana: 1, dia: 'domingo' } })).ok).toBe(true)
    })

    it('van en un día concreto', () => {
      expect(errorsOf(repeated({ semana: null, dia: null }))[0]).toContain('va en un día concreto')
    })

    it('no llevan opciones ni son libres', () => {
      const options = [{ nombre: 'Pan', elementos: [{ alimento: 'Pan integral' }] }]
      expect(errorsOf(repeated({ opciones: options }))[0]).toContain('no lleva opciones ni es libre')
      expect(errorsOf(repeated({ libre: true }))[0]).toContain('no lleva opciones ni es libre')
    })

    it('no se repiten a sí mismos ni de una semana que no existe', () => {
      expect(errorsOf(repeated({ semana: 1 }))[0]).toContain('no puede repetirse a sí mismo')
      expect(errorsOf(repeated({ repite: { semana: 3, dia: 'sabado' } }))[0]).toContain('La dieta tiene 2 semanas')
    })
  })

  it('rechaza libre con opciones y no libre sin opciones', () => {
    expect(errorsOf(minimal({ libre: true }))[0]).toContain('Una comida libre no lleva opciones')
    expect(errorsOf(minimal({ opciones: [] }))[0]).toContain('Pon al menos una opción')
  })

  it('rechaza elementos con plato y alimento, o plato con cantidad', () => {
    const both = { opciones: [{ nombre: 'A', elementos: [{ plato: 'P', alimento: 'F' }] }] }
    expect(errorsOf(minimal(both))[0]).toBe(
      'Comida 1 › opción 1 › elemento 1: Cada elemento lleva un plato o un alimento, no los dos.',
    )
    const dish = { opciones: [{ nombre: 'A', elementos: [{ plato: 'P', cantidad: 100 }] }] }
    expect(errorsOf(minimal(dish))[0]).toContain('Los platos no llevan cantidad')
    const none = { opciones: [{ nombre: 'A', elementos: [{}] }] }
    expect(errorsOf(minimal(none))[0]).toContain('lleva un plato o un alimento')
  })

  it('pide la cantidad cuando hay unidad', () => {
    const slot = { opciones: [{ nombre: 'A', elementos: [{ alimento: 'Pan', unidad: 'tostada' }] }] }
    expect(errorsOf(minimal(slot))[0]).toBe('Comida 1 › opción 1 › elemento 1 › cantidad: Pon la cantidad de «tostada».')
  })

  it('valida las recetas de los platos nuevos', () => {
    const dish = (ingredientes: Json[], nombre = 'Guiso') => ({ nombre, ingredientes })
    const protein = { alimento: 'Pollo', papel: 'proteina_principal' }
    const raw = (platos: Json[]) => minimal({}, { platos_nuevos: platos })
    expect(errorsOf(raw([dish([{ alimento: 'Cebolla', papel: 'periferico' }])]))[0]).toBe(
      'Plato nuevo 1 › ingrediente 1: Un periférico lleva cantidad y base (ración o tanda).',
    )
    expect(errorsOf(raw([dish([protein], 'Guiso'), dish([protein], 'GUISO')]))[0]).toContain('Plato nuevo 2 › nombre')
    expect(errorsOf(raw([dish([{ alimento: 'Sal', papel: 'basico', unidad: 'pizca' }])]))[0]).toContain('Pon la cantidad')
  })

  describe('varias principales con porcentaje', () => {
    const dish = (ingredientes: Json[]) => ({ nombre: 'Revuelto', ingredientes })
    const egg = { alimento: 'Huevo', papel: 'proteina_principal' }
    const prawn = { alimento: 'Gambas', papel: 'proteina_principal' }
    const parseDish = (ingredientes: Json[]) => parseDietText(minimal({}, { platos_nuevos: [dish(ingredientes)] }))

    it('dos principales sin porcentaje son válidas (el reparto igual lo pone el borrador)', () => {
      const result = parseDish([egg, prawn])
      expect(result.ok && result.file.platos_nuevos[0].ingredientes.map((item) => item.porcentaje)).toEqual([null, null])
    })

    it('acepta 40/60, también como texto con coma', () => {
      expect(parseDish([{ ...egg, porcentaje: 40 }, { ...prawn, porcentaje: 60 }]).ok).toBe(true)
      const text = parseDish([{ ...egg, porcentaje: '33,3' }, { ...prawn, porcentaje: '66,7' }])
      expect(text.ok && text.file.platos_nuevos[0].ingredientes[0].porcentaje).toBe(33.3)
    })

    it('rechaza lo que no suma 100 y la mezcla de con y sin porcentaje', () => {
      const message = 'Los porcentajes de la proteína principal tienen que sumar 100.'
      const sum = errorsOf(minimal({}, { platos_nuevos: [dish([{ ...egg, porcentaje: 40 }, { ...prawn, porcentaje: 50 }])] }))
      expect(sum).toHaveLength(1)
      expect(sum[0]).toMatch(/^Plato nuevo 1 › .*: /)
      expect(sum[0]).toContain(message)
      expect(errorsOf(minimal({}, { platos_nuevos: [dish([{ ...egg, porcentaje: 40 }, prawn])] }))[0]).toContain('tienen que sumar 100')
    })

    it('los hidratos se comprueban por separado de las proteínas', () => {
      const carb = { alimento: 'Arroz', papel: 'hidrato_principal' }
      const bad = errorsOf(minimal({}, { platos_nuevos: [dish([egg, carb, { ...carb, alimento: 'Pasta', porcentaje: 20 }])] }))
      expect(bad[0]).toContain('Los porcentajes del hidrato principal')
      expect(parseDish([egg, { ...carb, porcentaje: 70 }, { ...carb, alimento: 'Pasta', porcentaje: 30 }]).ok).toBe(true)
    })

    it('rechaza un porcentaje fuera de 1 a 100', () => {
      expect(errorsOf(minimal({}, { platos_nuevos: [dish([{ ...egg, porcentaje: 0 }, prawn])] }))[0]).toContain('no puede bajar de 1')
      expect(errorsOf(minimal({}, { platos_nuevos: [dish([{ ...egg, porcentaje: 101 }, prawn])] }))[0]).toContain('no puede pasar de 100')
    })
  })

  describe('rango por ración de las principales', () => {
    const dish = (ingredientes: Json[]) => ({ nombre: 'Lentejas', ingredientes })
    const lentils = { alimento: 'Lentejas', papel: 'hidrato_principal' }
    const parseDish = (ingredientes: Json[]) => parseDietText(minimal({}, { platos_nuevos: [dish(ingredientes)] }))
    const errorsFor = (ingredientes: Json[]) => errorsOf(minimal({}, { platos_nuevos: [dish(ingredientes)] }))

    it('acepta el rango en las principales, también como texto con coma, y lo deja en null si falta', () => {
      const result = parseDish([{ ...lentils, racion_min_g: 60, racion_max_g: '90,5' }, { alimento: 'Pollo', papel: 'proteina_principal' }])
      expect(result.ok && result.file.platos_nuevos[0].ingredientes.map((item) => [item.racion_min_g, item.racion_max_g])).toEqual([
        [60, 90.5],
        [null, null],
      ])
    })

    it('el corte es opcional y no pasa de 40 caracteres', () => {
      expect(parseDish([{ ...lentils, corte: 'en filetes' }]).ok).toBe(true)
      expect(parseDish([lentils]).ok).toBe(true)
      expect(parseDish([{ ...lentils, corte: 'x'.repeat(41) }]).ok).toBe(false)
    })

    it('acepta solo el mínimo o solo el máximo', () => {
      expect(parseDish([{ ...lentils, racion_min_g: 60 }]).ok).toBe(true)
      expect(parseDish([{ ...lentils, racion_max_g: 90 }]).ok).toBe(true)
    })

    it('rechaza máximo menor que mínimo', () => {
      expect(errorsFor([{ ...lentils, racion_min_g: 90, racion_max_g: 60 }])).toEqual([
        'Plato nuevo 1 › ingrediente 1 › racion_max_g: El máximo por ración no puede ser menor que el mínimo.',
      ])
    })

    it('rechaza 0, negativos y más de 1000 g', () => {
      expect(errorsFor([{ ...lentils, racion_min_g: 0 }])[0]).toContain('no puede bajar de')
      expect(errorsFor([{ ...lentils, racion_max_g: 1001 }])[0]).toContain('no puede pasar de 1000')
    })

    it('rechaza el rango en un periférico o un básico con un mensaje claro', () => {
      const message = 'El rango por ración (racion_min_g y racion_max_g) solo va en la proteína y el hidrato principales.'
      const peripheral = { alimento: 'Cebolla', papel: 'periferico', cantidad: 1, base: 'racion', racion_max_g: 50 }
      expect(errorsFor([peripheral])).toEqual([`Plato nuevo 1 › ingrediente 1: ${message}`])
      expect(errorsFor([{ alimento: 'Sal', papel: 'basico', racion_min_g: 5 }])).toEqual([`Plato nuevo 1 › ingrediente 1: ${message}`])
    })
  })

  it('valida los alimentos nuevos', () => {
    const food = { nombre: 'Curry', tipo: 'Otro', kcal: '325,5', proteina: 14, hidratos: 40, grasa: 14, tienda: 'Mercadona', ubicacion: 'Despensa' }
    const ok = parseDietText(minimal({}, { alimentos_nuevos: [food] }))
    expect(ok.ok && ok.file.alimentos_nuevos[0].kcal).toBe(325.5)
    const bad = errorsOf(minimal({}, { alimentos_nuevos: [{ ...food, kcal: 2000 }] }))
    expect(bad[0]).toBe('Alimento nuevo 1: Revisa el dato de kcal: no puede pasar de 900.')
  })
})

describe('mensajes en claro', () => {
  const food = { nombre: 'Curry', tipo: 'otro', kcal: 300, proteina: 14, hidratos: 40, grasa: 14, tienda: 'otra', ubicacion: 'despensa' }

  it('avisa de lo que falta con una frase', () => {
    const raw = JSON.stringify({ version: 1, semanas: 1 })
    expect(errorsOf(raw)).toEqual(['Falta la lista de comidas.'])
    expect(errorsOf(minimal({}, { alimentos_nuevos: [{ ...food, kcal: undefined }] }))).toEqual([
      'Alimento nuevo 1: Falta el dato de kcal.',
    ])
  })

  it('traduce la semana, los valores permitidos y los tipos', () => {
    expect(errorsOf(minimal({ semana: 5 }, { semanas: 4 }))[0]).toBe('Comida 1: La semana tiene que ser un número de 1 a 4.')
    expect(errorsOf(minimal({ comida: 'brunch' }))[0]).toBe(
      'Comida 1: Valor no válido en la comida. Usa uno de estos: «desayuno», «media_manana», «almuerzo», «merienda», «cena».',
    )
    expect(errorsOf(minimal({ opciones: 'nada' }))[0]).toBe('Comida 1: Revisa la lista de opciones: se esperaba una lista.')
  })

  it('traduce vacíos, listas vacías y textos largos', () => {
    expect(errorsOf(minimal({ opciones: [{ nombre: ' ', elementos: [{ alimento: 'Pan' }] }] }))[0]).toBe(
      'Comida 1 › opción 1: No puede estar vacío: el nombre.',
    )
    expect(errorsOf(minimal({ opciones: [{ nombre: 'A', elementos: [] }] }))[0]).toBe(
      'Comida 1 › opción 1: Pon al menos 1 en la lista de elementos.',
    )
    expect(errorsOf(minimal({ opciones: [{ nombre: 'x'.repeat(121), elementos: [{ alimento: 'Pan' }] }] }))[0]).toBe(
      'Comida 1 › opción 1: Es demasiado largo: el nombre admite hasta 120 caracteres.',
    )
  })

  it('un número vacío cuenta como ausente y no como 0', () => {
    expect(errorsOf(minimal({}, { alimentos_nuevos: [{ ...food, kcal: '' }] }))).toEqual([
      'Alimento nuevo 1: Falta el dato de kcal.',
    ])
  })
})

describe('pasos de los platos nuevos', () => {
  const dish = (extra: Json = {}) => ({
    nombre: 'Guiso',
    ingredientes: [{ alimento: 'Pollo', papel: 'proteina_principal' }],
    ...extra,
  })
  const parse = (extra: Json) => parseDietText(minimal({}, { platos_nuevos: [dish(extra)] }))

  it('sin pasos queda una lista vacía', () => {
    const result = parse({})
    expect(result.ok && result.file.platos_nuevos[0].pasos).toEqual([])
  })

  it('recorta los pasos', () => {
    const result = parse({ pasos: ['  Dora el pollo ', 'Sirve'] })
    expect(result.ok && result.file.platos_nuevos[0].pasos).toEqual(['Dora el pollo', 'Sirve'])
  })

  it('rechaza más de 8, vacíos y largos de más de 200', () => {
    expect(errorsOf(minimal({}, { platos_nuevos: [dish({ pasos: Array(9).fill('Paso') })] }))[0]).toBe(
      'Plato nuevo 1: Hay demasiados en la lista de pasos: como mucho 8.',
    )
    expect(errorsOf(minimal({}, { platos_nuevos: [dish({ pasos: ['  '] })] }))[0]).toBe(
      'Plato nuevo 1 › paso 1: No puede estar vacío: «0».',
    )
    expect(errorsOf(minimal({}, { platos_nuevos: [dish({ pasos: ['x'.repeat(201)] })] }))[0]).toContain('admite hasta 200')
  })
})

describe('formatIssue y extractJson', () => {
  it('formatea rutas con índices desde 1', () => {
    const path = ['comidas', 3, 'opciones', 0, 'elementos', 1, 'cantidad']
    expect(formatIssue({ path, message: 'mal' })).toBe('Comida 4 › opción 1 › elemento 2 › cantidad: mal')
  })
  it('devuelve solo el mensaje si no hay ruta', () => {
    expect(formatIssue({ path: [], message: 'mal' })).toBe('mal')
  })
  it('extrae el JSON entre llaves o devuelve el texto si no hay', () => {
    expect(extractJson('hola {"a":1} adiós')).toBe('{"a":1}')
    expect(extractJson('  nada  ')).toBe('nada')
  })
})

describe('límites de opciones', () => {
  const withOptions = (count: number) =>
    minimal({
      opciones: Array.from({ length: count }, (_, index) => ({
        nombre: `Fruta ${index}`,
        elementos: [{ alimento: 'Manzana', cantidad: 1, unidad: 'ud' }],
      })),
    })

  it('admite 20 opciones en un bloque (la media mañana real trae 12 frutas y castañas)', () => {
    expect(parseDietText(withOptions(20)).ok).toBe(true)
  })

  it('rechaza 21', () => {
    expect(errorsOf(withOptions(21)).join(' ')).toContain('como mucho 20')
  })
})

describe('dietChunkSchema y parseDietJson', () => {
  const empty = { version: 1, semanas: 1, comidas: [] }

  it('el trozo admite 0 comidas y la dieta entera no', () => {
    expect(parseDietJson(empty, dietChunkSchema).ok).toBe(true)
    expect(parseDietJson(empty).ok).toBe(false)
  })

  it('da los mismos mensajes que parseDietText', () => {
    const raw = minimal({ dia: null })
    const viaText = errorsOf(raw)
    const viaJson = parseDietJson(JSON.parse(raw))
    expect(viaJson.ok).toBe(false)
    if (!viaJson.ok) expect(viaJson.errors).toEqual(viaText)
  })
})

describe('alternativas y conservación', () => {
  const withElement = (elemento: Json, extra: Json = {}) =>
    minimal({ opciones: [{ nombre: 'Pan', elementos: [elemento] }] }, extra)
  const rye = { alimento: 'Pan de centeno', cantidad: 1, unidad: 'tostada' }

  it('acepta un elemento con alternativas y, sin ellas, deja la lista vacía', () => {
    const result = parseDietText(withElement({ alimento: 'Pan integral', alternativas: [rye, { alimento: 'Pan de pita' }] }))
    expect(result.ok && result.file.comidas[0].opciones[0].elementos[0].alternativas).toHaveLength(2)
    const empty = parseDietText(withElement({ alimento: 'Pan integral', alternativas: null }))
    expect(empty.ok && empty.file.comidas[0].opciones[0].elementos[0].alternativas).toEqual([])
  })

  it('no deja mezclar platos y alimentos en un «o»', () => {
    expect(errorsOf(withElement({ alimento: 'Pan integral', alternativas: [{ plato: 'Lentejas' }] }))).toEqual([
      'Comida 1 › opción 1 › elemento 1: Las alternativas de un elemento son del mismo tipo: todas platos o todas alimentos.',
    ])
  })

  it('aplica a cada alternativa la regla de los elementos', () => {
    const errors = errorsOf(withElement({ alimento: 'Pan integral', alternativas: [{ alimento: 'Pan de centeno', unidad: 'tostada' }] }))
    expect(errors).toEqual(['Comida 1 › opción 1 › elemento 1 › alternativa 1 › cantidad: Pon la cantidad de «tostada».'])
  })

  it('admite como mucho 4 alternativas', () => {
    const errors = errorsOf(withElement({ alimento: 'Pan integral', alternativas: Array(5).fill(rye) }))
    expect(errors).toEqual(['Comida 1 › opción 1 › elemento 1: Hay demasiados en la lista de alternativas: como mucho 4.'])
  })

  it('lee la conservación sin mirar mayúsculas y rechaza otra', () => {
    const food = (conservacion: string) => ({
      alimentos_nuevos: [{ nombre: 'Rúcula', tipo: 'otro', kcal: 25, proteina: 3, hidratos: 4, grasa: 1, tienda: 'fruteria', ubicacion: 'nevera', conservacion }],
    })
    const ok = parseDietText(withElement(rye, food('Se congela')))
    expect(ok.ok && ok.file.alimentos_nuevos[0].conservacion).toBe('se_congela')
    expect(errorsOf(withElement(rye, food('eterna')))[0]).toContain('la conservación')
  })

  describe('tipo_principal de un alimento nuevo', () => {
    const food = (tipo_principal?: string) => ({
      alimentos_nuevos: [{ nombre: 'Pollo', tipo: 'proteina', kcal: 110, proteina: 23, hidratos: 0, grasa: 2, tienda: 'carniceria', ubicacion: 'nevera', tipo_principal }],
    })
    const kindOf = (tipo?: string) => {
      const result = parseDietText(withElement(rye, food(tipo)))
      return result.ok ? result.file.alimentos_nuevos[0].tipo_principal : 'error'
    }

    it.each(['magra', 'grasa', 'conserva', 'huevo', 'claras', 'embutido', 'lacteo', 'queso_graso', 'con_hueso', 'seco', 'tuberculo', 'pan'])(
      'acepta «%s»',
      (tipo) => expect(kindOf(tipo)).toBe(tipo),
    )
    it('sin la clave queda sin tipo', () => expect(kindOf(undefined)).toBeUndefined())
    it('lee el tipo sin mirar mayúsculas', () => expect(kindOf('Queso graso')).toBe('queso_graso'))
    it('un tipo inventado no tumba la importación: queda sin tipo', () => expect(kindOf('superproteina')).toBeNull())
  })
})
