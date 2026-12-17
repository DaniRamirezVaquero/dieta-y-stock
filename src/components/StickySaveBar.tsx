import type { ReactNode } from 'react'

type StickySaveBarProps = {
  // El botón de guardar y lo que va pegado a él (error, «Cancelar»). Sin nada, no hay panel.
  children?: ReactNode
  // Avisos sueltos encima del panel (cada uno con su propio fondo).
  above?: ReactNode
}

// Pie fijo de un formulario largo: guardar queda siempre a la vista, encima de la barra de navegación. Va al final
// del formulario, así que al llegar abajo ocupa su sitio y no tapa el último campo; `data-save-bar` hace que al
// enfocar un campo se deje hueco para él (index.css). En pantallas de menos de 500 px de alto (teclado abierto) no
// se fija: con la navegación debajo no quedaría sitio para el campo que se está escribiendo.
export function StickySaveBar({ children, above }: StickySaveBarProps) {
  const filled = children !== undefined && children !== null && children !== false
  return (
    <div data-save-bar className="sticky bottom-[calc(6rem+env(safe-area-inset-bottom))] z-10 flex flex-col gap-2 [@media(max-height:500px)]:static">
      {above}
      {filled && (
        <div className="flex flex-col gap-2 rounded-card bg-card p-2 shadow-flotante dark:ring-1 dark:ring-border">{children}</div>
      )}
    </div>
  )
}
