import { Button } from '@/components/ui/button'

// Lo habitual aquí: el código de una pantalla no ha llegado (sin conexión, o se publicó una versión nueva).
export function RouteError() {
  return (
    <div className="flex flex-col items-start gap-3">
      <p role="alert" className="text-body text-destructive">
        No hemos podido abrir esta pantalla. Comprueba la conexión y vuelve a intentarlo.
      </p>
      <Button type="button" onClick={() => window.location.reload()}>
        Reintentar
      </Button>
    </div>
  )
}
