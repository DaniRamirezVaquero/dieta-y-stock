export type CopyOutcome = 'copied' | 'manual'

// Sin API o sin permiso (iframe, navegador antiguo) → el usuario copia a mano.
export async function copyText(text: string): Promise<CopyOutcome> {
  if (!navigator.clipboard) return 'manual'
  try {
    await navigator.clipboard.writeText(text)
    return 'copied'
  } catch {
    return 'manual'
  }
}
