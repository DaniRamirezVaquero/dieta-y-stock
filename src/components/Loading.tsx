// Estado de carga de una pantalla: texto, no spinner, para que se lea con mala red.
export function Loading({ label = 'Cargando…' }: { label?: string }) {
  return (
    <p role="status" className="text-body text-muted-foreground">
      {label}
    </p>
  )
}
