// Límites que comparten la Edge Function y el cliente (sin Deno, jsr: ni npm:). El cliente los usa para no crear un
// trabajo que la función rechazaría después con un mensaje engañoso.
export const MAX_PROMPT_CHARS = 80_000
// Un trozo en `running` más viejo que esto se da por perdido (la función murió a mitad) y puede relanzarse.
export const STALE_RUNNING_MS = 145_000
