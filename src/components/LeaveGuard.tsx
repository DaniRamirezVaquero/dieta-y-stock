import { useBlocker } from 'react-router'
import { LeaveConfirm } from '@/components/LeaveConfirm'

type LeaveGuardProps = {
  // Se lee al navegar (no al pintar): así un «Guardar» que navega justo después puede apagarlo con un ref.
  when: () => boolean
  question: string
}

// Con cambios sin guardar, salir a otra ruta pide confirmación en una barra flotante sobre la de navegación.
export function LeaveGuard({ when, question }: LeaveGuardProps) {
  const blocker = useBlocker(({ currentLocation, nextLocation }) => when() && currentLocation.pathname !== nextLocation.pathname)
  if (blocker.state !== 'blocked') return null
  return <LeaveConfirm question={question} onStay={() => blocker.reset()} onLeave={() => blocker.proceed()} className="sticky bottom-24 z-10" />
}
