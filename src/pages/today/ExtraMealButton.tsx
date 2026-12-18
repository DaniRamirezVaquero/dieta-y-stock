import { Plus } from 'lucide-react'
import { Link } from 'react-router'
import { Button } from '@/components/ui/button'
import { extraMealPath, type DayScope } from '@/routes/paths'

// «Añadir comida» al final de la lista de «Hoy»: una comida puntual con su hora, que se suma al día (fase 48).
export function ExtraMealButton({ date, scope }: { date: string; scope: DayScope }) {
  return (
    <Button asChild variant="ghost" className="min-h-11 self-center text-primary hover:text-primary">
      <Link to={extraMealPath({ date, scope })}>
        <Plus strokeWidth={2.2} aria-hidden />
        Añadir comida
      </Link>
    </Button>
  )
}
