// Texto corto del resultado del buscador de nombre, para la región aria-live («2 alimentos tuyos y 5 productos de Mercadona»).
export function searchSummary(ownCount: number, productCount: number): string {
  const parts: string[] = []
  if (ownCount > 0) parts.push(`${ownCount} ${ownCount === 1 ? 'alimento tuyo' : 'alimentos tuyos'}`)
  if (productCount > 0) parts.push(`${productCount} ${productCount === 1 ? 'producto' : 'productos'} de Mercadona`)
  return parts.join(' y ')
}
