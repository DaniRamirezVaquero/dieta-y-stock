import { createContext, useContext } from 'react'

// En «Hoy» solo la comida «Ahora» lleva el botón principal sólido; en las demás tarjetas va tintado (issue 471).
export const NowCardContext = createContext(true)
export const useCardActionVariant = () => (useContext(NowCardContext) ? 'default' : 'tinted')
