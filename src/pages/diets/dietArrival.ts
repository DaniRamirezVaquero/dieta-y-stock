// Con qué se llega a una pantalla de la dieta tras importarla (`location.state`): desde «Guardar y elegir las
// opciones», a «Elige tus opciones»; y, ya guardado todo, a la ficha, que enseña «Dieta guardada».
export const FROM_IMPORT = { fromImport: true } as const
export const DIET_SAVED = { dietSaved: true } as const

const has = (state: unknown, key: string) => (state as Record<string, unknown> | null | undefined)?.[key] === true

export const cameFromImport = (state: unknown) => has(state, 'fromImport')
export const cameFromSaving = (state: unknown) => has(state, 'dietSaved')
