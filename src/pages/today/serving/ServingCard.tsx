import { useId, useState } from 'react'
import { FoldSection } from '@/components/FoldSection'
import { Segmented } from '@/components/Segmented'
import type { PotShare } from '@/lib/cookingCard'
import { servedFromPot, type ServingSplit } from '@/lib/servingShares'
import type { DayPerson } from '../useDayPortions'
import { LadlesView } from './LadlesView'
import { PlatesView } from './PlatesView'

type View = 'plates' | 'ladles'
const VIEWS = [
  { value: 'plates', label: 'Platos' },
  { value: 'ladles', label: 'Cucharones' },
] as const

const storageKey = (dishKey: string) => `taper:reparto:${dishKey}`

// La vista elegida se recuerda por plato; sin almacenamiento, vale la de partida.
function savedView(dishKey: string): View | null {
  try {
    const value = localStorage.getItem(storageKey(dishKey))
    return value === 'plates' || value === 'ladles' ? value : null
  } catch {
    return null
  }
}
function saveView(dishKey: string, view: View) {
  try {
    localStorage.setItem(storageKey(dishKey), view)
  } catch {
    // Almacenamiento bloqueado: solo dura mientras la ficha está abierta.
  }
}

type ServingCardProps = {
  // Id de la opción (o del plato): con él se recuerda la vista.
  dishKey: string
  dishNames: string[]
  split: ServingSplit
  share: PotShare
  people: DayPerson[]
  apart: boolean
}

function ServingContent({ dishKey, dishNames, split, share, people, apart }: ServingCardProps) {
  const [view, setView] = useState<View>(() => savedView(dishKey) ?? (servedFromPot(dishNames) ? 'ladles' : 'plates'))
  const [weight, setWeight] = useState('')
  const choose = (next: View) => {
    setView(next)
    saveView(dishKey, next)
  }
  return (
    <div className="flex flex-col gap-3 pt-2">
      <Segmented label="Cómo servir" options={VIEWS} value={view} onChange={choose} />
      {view === 'plates' ? (
        <PlatesView split={split} people={people} />
      ) : (
        <LadlesView share={share} people={people} apart={apart} weight={weight} onWeight={setWeight} />
      )}
    </div>
  )
}

// «Cómo repartirlo»: siempre plegado al entrar; los dibujos no se construyen hasta abrirlo.
export function ServingCard({ flat = false, ...props }: ServingCardProps & { flat?: boolean }) {
  const id = useId()
  const [open, setOpen] = useState(false)
  const [opened, setOpened] = useState(false)
  return (
    <FoldSection
      id={id}
      title="Cómo repartirlo"
      flat={flat}
      headingLevel={flat ? 'h3' : 'h2'}
      open={open}
      onToggle={() => {
        setOpen(!open)
        setOpened(true)
      }}
    >
      {opened && <ServingContent {...props} />}
    </FoldSection>
  )
}
