import { useEffect, useState } from 'react'
import { Navigate, Outlet, useLocation } from 'react-router'
import { NewPasswordSkeleton } from '@/components/screenSkeletons'
import { recoveryLink } from '@/lib/recoveryLink'
import { supabase } from '@/lib/supabase'
import { ROUTES } from '@/routes/paths'

// Por encima de todas las rutas (y de las guardas de sesión): si la app se ha abierto desde el correo de
// recuperación en otra ruta, lleva a la de la contraseña nueva.
export function RecoveryGate() {
  const { pathname } = useLocation()
  const elsewhere = recoveryLink() !== null && pathname !== ROUTES.newPassword
  const [ready, setReady] = useState(false)

  // `getSession` espera a que supabase haya leído la URL: cambiar antes de ruta perdería el hash.
  useEffect(() => {
    if (elsewhere) void supabase.auth.getSession().then(() => setReady(true))
  }, [elsewhere])

  if (!elsewhere) return <Outlet />
  return ready ? <Navigate to={ROUTES.newPassword} replace /> : <NewPasswordSkeleton />
}
