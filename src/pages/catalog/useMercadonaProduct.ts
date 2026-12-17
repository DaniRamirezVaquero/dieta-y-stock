import { useEffect, useRef, useState } from 'react'
import { isBlankMacros } from '@/lib/foodData'
import type { FoodDraft } from '@/lib/foods'
import { lookupByProductName } from '@/lib/foodSearch'
import { fetchProductEan } from '@/lib/mercadona'
import { productGrams, type MercadonaProduct } from '@/lib/mercadonaFormat'
import { formatNumber, parseDecimal } from '@/lib/nutrition'
import { fetchOffMacros, OFF_NO_MACROS_MESSAGES } from '@/lib/openFoodFacts'
import { byWeightChange, formatBlocker, formatNoticeText, isByWeight, productChange, purchaseFormatChange, type ProductChangeOptions } from '@/lib/productDraft'
import type { Result } from '@/lib/result'

const MACRO_FIELDS = ['kcal', 'protein', 'carbs', 'fat'] as const

export type Macros = { kcal: number; protein: number; carbs: number; fat: number }

export type MacrosStatus =
  | { productId: string; kind: 'loading' }
  | { productId: string; kind: 'confirm'; macros: Macros; approx: string | null }
  | { productId: string; kind: 'done'; summary: string; approx: string | null }
  | { productId: string; kind: 'error'; message: string }

// «63 kcal, 4,3 g de proteína, 5,2 g de hidratos y 3 g de grasa»: lo que se ha escrito en la ficha.
export function macrosSummary({ kcal, protein, carbs, fat }: Macros): string {
  return `${formatNumber(kcal)} kcal, ${formatNumber(protein)} g de proteína, ${formatNumber(carbs)} g de hidratos y ${formatNumber(fat)} g de grasa`
}

// Lógica de vincular el alimento a un producto de Mercadona. Todo cambia el borrador: se guarda con «Guardar».
export function useMercadonaProduct(draft: FoodDraft, onChange: (change: Partial<FoodDraft>) => void) {
  const product = draft.mercadonaProduct
  const [macros, setMacros] = useState<MacrosStatus | null>(null)
  // Lo que cambió «Usar como formato de compra», que toca campos de más abajo: se dice en voz alta.
  const [formatNotice, setFormatNotice] = useState<string | null>(null)
  const currentId = useRef<string | null>(product?.id ?? null)
  const mounted = useRef(true)
  // Lo último escrito: las respuestas llegan tarde y no deben decidir con un borrador viejo.
  const latest = useRef(draft)

  useEffect(() => {
    latest.current = draft
    currentId.current = product?.id ?? null
  }, [draft, product])
  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
    }
  }, [])

  // Elegir un producto rellena lo que la persona no ha escrito: el nombre, la tienda, el formato de compra y los macros.
  function choose(chosen: MercadonaProduct, options: ProductChangeOptions = {}) {
    const current = latest.current
    const { change, notice } = productChange(current, chosen, options)
    onChange(change)
    currentId.current = chosen.id
    setMacros(null)
    setFormatNotice(notice)
    if (isBlankMacros(current)) void bringMacros(chosen)
  }

  async function bringMacros(target: MercadonaProduct) {
    setMacros({ productId: target.id, kind: 'loading' })
    const ean = await fetchProductEan(target.id)
    let result: Result<Macros> = ean.error ? ean : await fetchOffMacros(ean.data)
    // Open Food Facts no tiene este producto o lo tiene sin macros: se prueban los de un alimento parecido por su nombre.
    let approx: string | null = null
    if (result.error && OFF_NO_MACROS_MESSAGES.includes(result.error.message)) {
      const similar = await lookupByProductName(target.name)
      if (similar) {
        result = { data: similar.candidate.macros, error: null }
        approx = `«${similar.query}» (${similar.candidate.source === 'usda' ? 'USDA, alimento crudo' : 'Open Food Facts'})`
      }
    }
    // Si se quitó o cambió el producto mientras cargaba, el resultado ya no vale.
    if (!mounted.current || currentId.current !== target.id) return
    if (result.error) {
      setMacros({ productId: target.id, kind: 'error', message: result.error.message })
      return
    }
    // Si ya había macros escritos quedan fuera de la vista: se pide confirmar antes de pisarlos.
    const hasMacros = MACRO_FIELDS.some((field) => (parseDecimal(latest.current[field]) ?? 0) > 0)
    if (hasMacros) setMacros({ productId: target.id, kind: 'confirm', macros: result.data, approx })
    else applyMacros(target.id, result.data, approx)
  }

  function applyMacros(productId: string, found: Macros, approx: string | null) {
    onChange({ kcal: formatNumber(found.kcal), protein: formatNumber(found.protein), carbs: formatNumber(found.carbs), fat: formatNumber(found.fat) })
    setMacros({ productId, kind: 'done', summary: macrosSummary(found), approx })
  }

  // «Mantener»: se descartan los macros del producto y se dejan los escritos.
  function dismissMacros() {
    setMacros(null)
  }

  function applyPurchaseFormat() {
    const grams = product ? productGrams(product) : null
    if (!product || grams === null) return
    onChange(purchaseFormatChange(latest.current, product, grams))
    setFormatNotice(formatNoticeText(product, grams))
  }

  // Fase 34 B: «Al peso» pide en gramos y deja el producto como referencia; «Por envase» vuelve al envase del producto.
  function setByWeight(on: boolean) {
    if (on) {
      onChange(byWeightChange(latest.current))
      setFormatNotice('Se compra al peso: el producto queda como referencia.')
    } else applyPurchaseFormat()
  }

  function unlink() {
    onChange({ mercadonaProduct: null, mercadonaTouched: true })
    setMacros(null)
    setFormatNotice(null)
  }

  return {
    // Estado de los macros del producto actual (null si no hay o son de otro producto).
    macros: macros && macros.productId === product?.id ? macros : null,
    formatNotice,
    // Por qué el producto actual no vale como formato de compra (null = vale o no hay producto).
    formatBlocker: product ? formatBlocker(productGrams(product)) : null,
    choose,
    bringMacros,
    applyMacros,
    dismissMacros,
    applyPurchaseFormat,
    byWeight: isByWeight(draft),
    setByWeight,
    unlink,
  }
}
