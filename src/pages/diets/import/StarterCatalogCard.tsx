import { TriangleAlert } from 'lucide-react'
import { Button } from '@/components/ui/button'

// Lo que carga `load_starter_catalog` (migración del catálogo inicial).
const STARTER_FOODS = 191
const STARTER_DISHES = 5

type StarterCatalogCardProps = {
  label: string
  // Lo que cuesta cargarlo (p. ej. perder los cambios de la revisión): va a tamaño de cuerpo, dentro del aviso.
  hint?: string
  loading: boolean
  error: string | null
  onLoad: () => void
}

// Catálogo vacío: sin él la importación no reconoce tus nombres y cada alimento sale como nuevo. La tarjeta es el aviso.
export function StarterCatalogCard({ label, hint, loading, error, onLoad }: StarterCatalogCardProps) {
  return (
    <div className="flex flex-col gap-3 rounded-card bg-warning-soft p-3.5 text-body text-warning-foreground">
      <p className="flex items-start gap-2">
        <TriangleAlert className="mt-0.5 size-5 shrink-0" strokeWidth={1.9} aria-hidden />
        <span>
          <strong>Tu catálogo está vacío.</strong> Carga los {STARTER_FOODS} alimentos y {STARTER_DISHES} platos de tu dieta y la
          importación los reconocerá por su nombre. Luego puedes cambiarlos.
        </span>
      </p>
      {hint && <p>{hint}</p>}
      {error && (
        <p role="alert" className="text-destructive">
          {error}
        </p>
      )}
      <Button type="button" disabled={loading} onClick={onLoad}>
        {loading ? 'Cargando…' : label}
      </Button>
    </div>
  )
}
