/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_SUPABASE_URL: string
  readonly VITE_SUPABASE_ANON_KEY: string
  readonly VITE_VAPID_PUBLIC_KEY?: string
  // Solo en pruebas: hora a la que empieza el día por defecto.
  readonly VITE_DAY_CUTOFF?: string
}

interface ImportMeta {
  readonly env: ImportMetaEnv
}
