// Fila pulsable dentro de una tarjeta de la revisión (platos y alimentos nuevos).
export const CARD_BUTTON_CLASS =
  'flex min-h-11 w-full items-center gap-3 rounded-card p-3.5 text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-solid focus-visible:outline-ring'

// Las filas de alimentos nuevos son más altas: hay decenas y se pulsan con el pulgar.
export const FOOD_ROW_CLASS = `${CARD_BUTTON_CLASS} min-h-12`

// Botón de acción bajo una fila (no puede ir dentro del botón de la fila): 44 px y el texto puede partirse en dos líneas.
export const ROW_ACTION_CLASS = 'h-auto min-h-11 w-full justify-center py-2 text-center whitespace-normal'
