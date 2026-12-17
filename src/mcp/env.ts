type DenoLike = { env: { get(name: string): string | undefined } }

// Los secretos de la Edge Function. Fuera de Deno (tests) no hay ninguno.
export const readEnv = (name: string): string => (globalThis as { Deno?: DenoLike }).Deno?.env.get(name) ?? ''
