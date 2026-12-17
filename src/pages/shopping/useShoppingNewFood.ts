import { useEffect, useRef, useState } from 'react'
import { SEARCH_SELECT_TRIGGER } from '@/components/SearchSelect'
import type { Food } from '@/lib/foods'
import type { FoodPrefill } from '@/lib/productDraft'
import { useNewFood } from '@/pages/catalog/useNewFood'

// Pide un alimento nuevo desde un desplegable de la compra; `done` lo deja elegido donde se pidió.
export type OnCreateFood = (prefill: FoodPrefill, done: (food: Food) => void) => void

// El alta desde la compra: la lista sigue montada y oculta, así que al volver están la fila abierta, lo escrito,
// el scroll y el foco donde se dejaron.
export function useShoppingNewFood(householdId: string, onFood: (food: Food) => void) {
  const done = useRef<((food: Food) => void) | null>(null)
  const origin = useRef<{ scrollY: number; trigger: HTMLElement | null } | null>(null)
  const [announcement, setAnnouncement] = useState('')
  const newFood = useNewFood(householdId, {
    onFood,
    onCreated: (_, food) => {
      done.current?.(food)
      setAnnouncement(`Alimento «${food.name}» creado y elegido.`)
    },
    onClose: () => {
      done.current = null
    },
  })

  const create: OnCreateFood = (prefill, onDone) => {
    done.current = onDone
    // La hoja del desplegable aún está abierta: su disparador es al que hay que volver.
    const trigger = document.querySelector<HTMLElement>(`${SEARCH_SELECT_TRIGGER}[data-state="open"]`)
    origin.current = { scrollY: window.scrollY, trigger }
    setAnnouncement('')
    newFood.start('shopping', prefill)
  }

  useEffect(() => {
    const back = origin.current
    if (newFood.creating || !back) return
    origin.current = null
    window.scrollTo(0, back.scrollY)
    back.trigger?.focus({ preventScroll: true })
  }, [newFood.creating])

  return { ...newFood, create, announcement }
}
