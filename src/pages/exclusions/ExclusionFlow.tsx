import { useRef, useState } from 'react'
import { ExclusionPicker } from './ExclusionPicker'
import { ExclusionSheet, type ExclusionChange } from './ExclusionSheet'
import { useExclusionData } from './useExclusionData'

type Props = {
  householdId: string
  userId: string
  name: string
  mine: boolean
  // undefined = cerrado; null = empezar eligiendo alimento; un id = su hoja.
  target: string | null | undefined
  onClose: () => void
  onSaved: (change: ExclusionChange) => void
}

// Elegir alimento (si no viene puesto) y su hoja. Solo carga mientras está abierto.
function OpenFlow({ householdId, userId, name, mine, target, onClose, onSaved }: Props & { target: string | null }) {
  const data = useExclusionData(householdId)
  const [foodId, setFoodId] = useState(target)
  const [picking, setPicking] = useState(target === null)
  // Al elegir, la lista se cierra sola: ese cierre no acaba el flujo.
  const picked = useRef(false)
  return (
    <>
      <ExclusionPicker
        title={mine ? '¿Qué no comes?' : `¿Qué no come ${name}?`}
        userId={userId}
        data={data}
        open={picking}
        onPick={(id) => {
          picked.current = true
          setFoodId(id)
        }}
        onOpenChange={(open) => {
          if (open) return
          setPicking(false)
          if (!picked.current && foodId === null) onClose()
          picked.current = false
        }}
      />
      <ExclusionSheet
        householdId={householdId}
        userId={userId}
        name={name}
        mine={mine}
        data={data}
        foodId={picking ? null : foodId}
        onRepick={target === null ? () => setPicking(true) : undefined}
        onClose={onClose}
        onSaved={(change) => {
          onSaved(change)
          onClose()
        }}
      />
    </>
  )
}

export function ExclusionFlow({ target, ...props }: Props) {
  return target === undefined ? null : <OpenFlow {...props} target={target} />
}
