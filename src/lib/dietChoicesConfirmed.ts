// Las opciones de una dieta ya se han confirmado (guardadas desde «Elige tus opciones» o con la propuesta de la
// importación): a partir de ahí no se vuelve a proponer nada por coincidencia con la dieta anterior.
const key = (dietId: string) => `diets:choices:${dietId}:confirmed`

export function isChoicesConfirmed(dietId: string): boolean {
  try {
    return localStorage.getItem(key(dietId)) === '1'
  } catch {
    return false
  }
}

export function markChoicesConfirmed(dietId: string): void {
  try {
    localStorage.setItem(key(dietId), '1')
  } catch {
    // Sin almacenamiento: la próxima vez puede volver a proponer; no pasa nada grave.
  }
}
