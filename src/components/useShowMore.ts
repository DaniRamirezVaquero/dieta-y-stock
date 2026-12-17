import { useEffect, useRef, useState } from 'react'

// Recorta una lista hasta que se pide ver el resto; entonces el foco va a la primera fila nueva. `resetKey`
// vuelve a recortar cuando la lista es otra.
export function useShowMore<T>(items: readonly T[], limit: number | undefined, resetKey: string) {
  const [expandedFor, setExpandedFor] = useState<string | null>(null)
  const listRef = useRef<HTMLUListElement>(null)
  const focusFrom = useRef<number | null>(null)
  const expanded = expandedFor === resetKey
  const shown = limit === undefined || expanded ? items : items.slice(0, limit)

  useEffect(() => {
    if (focusFrom.current === null) return
    const rows = listRef.current?.querySelectorAll<HTMLButtonElement>(':scope > li > button')
    rows?.[focusFrom.current]?.focus()
    focusFrom.current = null
  }, [expanded])

  return {
    shown,
    hidden: items.length - shown.length,
    listRef,
    showAll: () => {
      focusFrom.current = shown.length
      setExpandedFor(resetKey)
    },
  }
}
