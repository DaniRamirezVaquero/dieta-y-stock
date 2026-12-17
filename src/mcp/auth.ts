// Un token corto se podría adivinar: con menos de esto la función no atiende a nadie.
export const MIN_TOKEN_LENGTH = 32

const BEARER = /^Bearer +(\S+)$/i

// `Authorization: Bearer <token>` o `x-api-key: <token>`. Nunca en la dirección: quedaría en los registros.
export function tokenFrom(headers: Headers): string | null {
  return BEARER.exec(headers.get('authorization')?.trim() ?? '')?.[1] ?? headers.get('x-api-key')?.trim() ?? null
}

const digest = async (text: string) =>
  new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)))

// Compara los resúmenes enteros: el tiempo no dice cuánto del token se ha acertado.
export async function isValidToken(given: string | null, expected: string): Promise<boolean> {
  if (given === null || expected.length < MIN_TOKEN_LENGTH) return false
  const [a, b] = await Promise.all([digest(given), digest(expected)])
  return a.reduce((diff, byte, index) => diff | (byte ^ b[index]), 0) === 0
}

export type TokenOwner = { token: string; userId: string }

// Cada token es de una persona: devuelve de quién es el que llega, o null si no es de nadie.
// Se comprueban todos aunque uno acierte, para que el tiempo no diga cuál era.
export async function userIdForToken(given: string | null, owners: ReadonlyArray<TokenOwner>): Promise<string | null> {
  const matches = await Promise.all(owners.map(async (owner) => ((await isValidToken(given, owner.token)) ? owner.userId : null)))
  return matches.find((userId) => userId !== null) ?? null
}
