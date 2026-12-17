// Genera un par de claves VAPID (ECDSA P-256) para los avisos push. Sin dependencias; Node ≥ 20.
//
//   node scripts/generate-vapid-keys.mjs
//
// Imprime dos líneas:
//   VAPID_KEYS=...              → supabase/functions/.env y .env.production (clave privada: secreto de la Edge Function)
//   VITE_VAPID_PUBLIC_KEY=...   → .env.local y las variables de Vercel (clave pública, base64url)
// NO commitees la salida ni la pegues en .env.example. La clave privada no se escribe en ningún fichero.
import { webcrypto } from 'node:crypto'

const { subtle } = webcrypto

const pair = await subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify'])
const publicKey = await subtle.exportKey('jwk', pair.publicKey)
const privateKey = await subtle.exportKey('jwk', pair.privateKey)
// La librería de la Edge Function no necesita (y a veces rechaza) estos campos.
for (const jwk of [publicKey, privateKey]) {
  delete jwk.key_ops
  delete jwk.ext
}

const raw = Buffer.from(await subtle.exportKey('raw', pair.publicKey)).toString('base64url')

console.log(`VAPID_KEYS=${JSON.stringify({ publicKey, privateKey })}`)
console.log(`VITE_VAPID_PUBLIC_KEY=${raw}`)
