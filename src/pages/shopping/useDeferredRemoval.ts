import { useCallback, useEffect, useRef, useState } from 'react'

// Quitar con «Deshacer» algo que no se puede volver a crear igual: se oculta al momento y no se borra de
// verdad hasta que se cierra el aviso (`commit`). Salir de la pantalla también lo borra.
export function useDeferredRemoval<T extends { foodId: string }>(remove: (item: T) => Promise<void>) {
  const [pending, setPending] = useState<T | null>(null)
  // Lo que no se enseña: lo pendiente y lo que se está borrando.
  const [hidden, setHidden] = useState<readonly string[]>([])
  const pendingRef = useRef<T | null>(null)
  const removeRef = useRef(remove)
  useEffect(() => {
    removeRef.current = remove
  })

  const show = (foodId: string) => setHidden((now) => now.filter((id) => id !== foodId))

  const take = useCallback((): T | null => {
    const item = pendingRef.current
    pendingRef.current = null
    setPending(null)
    return item
  }, [])

  const commit = useCallback(async () => {
    const item = take()
    if (!item) return
    await removeRef.current(item)
    show(item.foodId)
  }, [take])

  useEffect(() => () => void commit(), [commit])

  // Solo hay un aviso: quitar otra cosa da por bueno lo anterior.
  function request(item: T) {
    void commit()
    pendingRef.current = item
    setPending(item)
    setHidden((now) => [...now, item.foodId])
  }

  function undo(): T | null {
    const item = take()
    if (item) show(item.foodId)
    return item
  }

  return { pending, hidden, request, undo, commit }
}
