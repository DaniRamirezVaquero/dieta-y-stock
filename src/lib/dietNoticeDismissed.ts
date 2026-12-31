// El aviso de dieta que acaba o se repite, ya cerrado en «Plan»: cada persona, en cada móvil (issue 363).
// Se guarda la dieta, así que con otra dieta el aviso vuelve a salir.
const key = (userId: string) => `taper.dietNotice.${userId}`

export function dismissedDietNotice(userId: string): string | null {
  try {
    return localStorage.getItem(key(userId))
  } catch {
    return null
  }
}

export function dismissDietNotice(userId: string, dietId: string): void {
  try {
    localStorage.setItem(key(userId), dietId)
  } catch {
    // Sin almacenamiento, se cierra solo mientras la pantalla siga abierta.
  }
}
