// El guardado en marcha de lo contestado sobre los restos: quien vuelve a leerlos espera a que acabe.
let saving: Promise<unknown> = Promise.resolve()

export function trackScrapSave(save: Promise<unknown>): void {
  saving = Promise.allSettled([saving, save])
}

export const scrapsSaved = (): Promise<unknown> => saving
