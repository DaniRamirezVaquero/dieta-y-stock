export const exclusionCountText = (count: number): string =>
  count === 0 ? 'Nada marcado' : `${count} ${count === 1 ? 'alimento' : 'alimentos'}`
