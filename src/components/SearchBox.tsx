import { Search, X } from 'lucide-react'
import { Input } from '@/components/ui/input'

type SearchBoxProps = {
  value: string
  onChange: (value: string) => void
  // También es la etiqueta accesible: el campo no lleva texto visible encima.
  label: string
}

// Buscador de una lista: lupa a la izquierda y, con texto, una ✕ de 44 px para vaciarlo.
export function SearchBox({ value, onChange, label }: SearchBoxProps) {
  return (
    <div className="relative">
      <Search
        aria-hidden
        strokeWidth={1.9}
        className="pointer-events-none absolute top-1/2 left-3 size-5 -translate-y-1/2 text-muted-foreground"
      />
      <Input
        type="search"
        aria-label={label}
        placeholder={label}
        autoComplete="off"
        enterKeyHint="search"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className="pr-11 pl-10 [&::-webkit-search-cancel-button]:hidden"
      />
      {value !== '' && (
        <button
          type="button"
          aria-label="Vaciar la búsqueda"
          onClick={() => onChange('')}
          className="absolute inset-y-0 right-0 flex size-11 items-center justify-center rounded-control text-muted-foreground outline-offset-2 focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-ring"
        >
          <X className="size-5" strokeWidth={1.9} aria-hidden />
        </button>
      )}
    </div>
  )
}
