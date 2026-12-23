import { useEffect, useState } from 'react'
import { isBlankMacros } from '@/lib/foodData'
import type { FoodDraft } from '@/lib/foods'
import { useFoodNameSearch } from './useFoodNameSearch'
import type { NamedFood } from './useHouseholdFoods'

const NO_FOODS: NamedFood[] = []

// Pasar `nameSearch` a `FoodFields` marca el alimento como nuevo: empieza por buscar por nombre.
export type NameSearchConfig = {
  // Alimentos de la casa con los que comparar lo escrito.
  foods: NamedFood[]
  // Con él, cada alimento propio de la lista es un enlace a su ficha.
  linkTo?: (id: string) => string
}

type Target = 'product' | 'manual'

// Paso previo de un alimento nuevo sin datos: el nombre es un buscador y el resto de la ficha espera. Se sale de él
// una sola vez (elegir producto, «a mano» o una búsqueda sin resultados) y no se vuelve aunque cambie el nombre.
export function useFoodNameStep(
  draft: FoodDraft,
  config: NameSearchConfig | undefined,
  // Un error de validación señala un campo de la ficha (se pulsó «Guardar» sin abrirla): hay que enseñarlo.
  fichaInvalid: boolean,
) {
  // Solo cuenta cómo llega el borrador: quitar luego el producto o vaciar los macros no devuelve al paso.
  const [opened, setOpened] = useState(
    () => config === undefined || draft.skipNameSearch === true || draft.mercadonaProduct !== null || !isBlankMacros(draft),
  )
  const active = !opened
  const search = useFoodNameSearch(draft.name, config?.foods ?? NO_FOODS, { enabled: active })
  // Resto de la ficha (llega al abrirla) y a qué parte lleva el foco entonces (sin foco si se abre sola: se sigue escribiendo el nombre).
  const [rest, setRest] = useState<HTMLDivElement | null>(null)
  const [target, setTarget] = useState<Target | null>(null)

  // Se abre al terminar una búsqueda sin nada que elegir o al señalar la validación un campo de la ficha.
  if (active && (search.empty || fichaInvalid)) setOpened(true)

  useEffect(() => {
    // A mano, el foco va al primer botón de «Tipo» (el primer grupo), no a «Vincular a Mercadona», que va antes.
    if (target) rest?.querySelector<HTMLElement>(target === 'product' ? 'h2' : '[role="group"] button')?.focus()
  }, [rest, target])

  // `to`: dónde va el foco al abrirla por una elección de la persona.
  function open(to: Target) {
    setTarget(to)
    setOpened(true)
  }

  return { active, search, setRest, linkTo: config?.linkTo, open }
}
