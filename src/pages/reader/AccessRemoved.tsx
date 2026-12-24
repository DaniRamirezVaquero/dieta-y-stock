import { Lock, LogOut } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { DeadEnd } from './DeadEnd'

export function AccessRemoved({ personName, onSignOut }: { personName: string; onSignOut: () => void }) {
  return (
    <DeadEnd
      icon={Lock}
      title="Ya no tienes acceso"
      action={
        <Button type="button" variant="outline" className="md:self-start" onClick={onSignOut}>
          <LogOut strokeWidth={1.9} aria-hidden />
          Cerrar sesión
        </Button>
      }
    >
      {personName} ha dejado de compartir sus datos contigo. Si crees que es un error, díselo y que te mande un enlace nuevo.
    </DeadEnd>
  )
}
