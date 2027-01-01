import { useState, type ReactNode } from 'react'
import { Appear } from './Appear'
import { mergeOrder } from './mergeOrder'

type Item = { key: string; node: ReactNode }

// Filas de una lista que cambia: las que se van se pliegan, las nuevas se abren y las que siguen no se mueven ni se
// vuelven a montar (issue 460). Lo que está al montar no se anima.
export function AppearList({ items, className, innerClassName }: { items: Item[]; className?: string; innerClassName?: string }) {
  const keys = items.map((item) => item.key)
  const [state, setState] = useState(() => ({ initial: new Set(keys), keys }))
  if (keys.some((key) => !state.keys.includes(key))) setState({ ...state, keys: mergeOrder(state.keys, keys) })
  return state.keys.map((key) => {
    const item = items.find((candidate) => candidate.key === key)
    return (
      <Appear key={key} show={item !== undefined} enter={!state.initial.has(key)} slow className={className} innerClassName={innerClassName}>
        {item?.node}
      </Appear>
    )
  })
}
