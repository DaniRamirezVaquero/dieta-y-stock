import { useState } from 'react'
import { SearchSelect } from '@/components/SearchSelect'
import type { SearchOption } from '@/lib/optionSearch'

type Props = {
  title: string
  options: SearchOption<string>[]
  open: boolean
  onOpenChange: (open: boolean) => void
  // El id del alimento elegido.
  onPick: (foodId: string) => void
}

// Hoja inferior con buscador para «Cambiar» y «+ Añadir» al confirmar.
export function SwapFoodSheet({ title, options, open, onOpenChange, onPick }: Props) {
  // Mientras la hoja se va, conserva el título con el que estaba abierta.
  const [shown, setShown] = useState(title)
  if (open && shown !== title) setShown(title)
  return (
    <SearchSelect
      label={shown}
      searchLabel="Buscar un alimento"
      placeholder=""
      options={options}
      value=""
      onChange={(value) => onPick(value.slice('food:'.length))}
      emptyText="No hay alimentos que elegir."
      sheet={{ open, onOpenChange }}
    />
  )
}
