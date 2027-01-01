// El género de un alimento no se guarda: se deduce de la primera palabra del nombre («Pechuga de pollo» → «la»).
const FEMININE = new Set(['leche', 'carne', 'miel', 'sal', 'coliflor', 'nuez', 'nueces'])

export function foodArticle(name: string): 'el' | 'la' | 'los' | 'las' {
  const first = name.split(' ')[0].toLocaleLowerCase('es')
  const plural = first.endsWith('s') && !first.endsWith('arroz')
  const feminine = /as?$/.test(first) || FEMININE.has(first) || FEMININE.has(first.replace(/s$/, ''))
  if (plural) return feminine ? 'las' : 'los'
  return feminine ? 'la' : 'el'
}

// «el pollo», «la ternera»; con `of`, «del pollo», «de la ternera».
export function withArticle(name: string, of = false): string {
  const article = foodArticle(name)
  const noun = name.charAt(0).toLocaleLowerCase('es') + name.slice(1)
  if (!of) return `${article} ${noun}`
  return article === 'el' ? `del ${noun}` : `de ${article} ${noun}`
}
