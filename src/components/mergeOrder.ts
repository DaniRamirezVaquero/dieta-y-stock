// El orden de antes con lo nuevo en su sitio: lo que se va se queda donde estaba hasta recogerse.
export function mergeOrder(before: string[], next: string[]): string[] {
  const result = before.slice()
  next.forEach((key, index) => {
    if (result.includes(key)) return
    const previous = next[index - 1]
    result.splice(previous === undefined ? 0 : result.indexOf(previous) + 1, 0, key)
  })
  return result
}
