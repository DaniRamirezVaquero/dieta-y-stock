---
paths:
  - "src/lib/recoveryLink.ts"
  - "src/auth/RecoveryGate.tsx"
  - "src/pages/RecoverPasswordPage.tsx"
  - "src/pages/NewPasswordPage.tsx"
  - "src/pages/CredentialsForm.tsx"
  - "src/components/AuthShell.tsx"
---

# Acceso y recuperar contraseña

- `recoveryLink` se importa en `supabase.ts` antes de `createClient`: supabase-js consume el hash del enlace.
- `RecoveryGate` espera a `getSession` antes de redirigir, para no perder el hash.
- Depende del flujo implícito; si se pasa a PKCE hay que rehacer la detección.
- En Supabase (producción, a mano): `…/recuperar/nueva` en Redirect URLs, SMTP propio (el de serie solo envía al equipo del proyecto), plantilla «Reset Password» en español y caducidad de 3600 s («Vale una hora»).
