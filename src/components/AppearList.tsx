import { useState, type ReactNode } from 'react'
import { Appear } from './Appear'

type Item = { key: string; node: ReactNode }

// El orden de antes con lo nuevo en su sitio: lo que se va se queda donde estaba hasta recogerse.
function merge(before: string[], next: string[]): string[] {
  const result = before.slice()
  next.forEach((key, index) => {
    if (result.includes(key)) return
    const previous = next[index - 1]
    result.splice(previous === undefined ? 0 : result.indexOf(previous) + 1, 0, key)
  })
  return result
}

// Filas de una lista que cambia: las que se van se pliegan, las nuevas se abren y las que siguen no se mueven ni se
// vuelven a montar (issue 460). Lo que está al montar no se anima.
export function AppearList({ items, className, innerClassName }: { items: Item[]; className?: string; innerClassName?: string }) {
  const keys = items.map((item) => item.key)
  const [state, setState] = useState(() => ({ initial: new Set(keys), keys }))
  if (keys.some((key) => !state.keys.includes(key))) setState({ ...state, keys: merge(state.keys, keys) })
  return state.keys.map((key) => {
    const item = items.find((candidate) => candidate.key === key)
    return (
      <Appear key={key} show={item !== undefined} enter={!state.initial.has(key)} slow className={className} innerClassName={innerClassName}>
        {item?.node}
      </Appear>
    )
  })
}
