import { useEffect } from 'react'
import { useBlocker } from 'react-router'
import { LeaveConfirm } from '@/components/LeaveConfirm'

type LeaveGuardProps = {
  // Se lee al navegar (no al pintar): así un «Guardar» que navega justo después puede apagarlo con un ref.
  when: () => boolean
  question: string
  detail?: string
  className?: string
}

// Con cambios sin guardar, salir a otra ruta pide confirmación en una barra flotante sobre la de navegación.
export function LeaveGuard({ when, question, detail, className = 'sticky bottom-24 z-10' }: LeaveGuardProps) {
  const blocker = useBlocker(({ currentLocation, nextLocation }) => when() && currentLocation.pathname !== nextLocation.pathname)
  // Recargar o cerrar la pestaña no pasa por el router: ahí pregunta el navegador.
  useEffect(() => {
    const warn = (event: BeforeUnloadEvent) => {
      if (when()) event.preventDefault()
    }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [when])
  if (blocker.state !== 'blocked') return null
  return <LeaveConfirm question={question} detail={detail} onStay={() => blocker.reset()} onLeave={() => blocker.proceed()} className={className} />
}
