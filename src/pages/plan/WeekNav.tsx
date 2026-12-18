import type { ReactNode } from 'react'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { addDays, formatWeekRange } from '@/lib/dates'

type WeekNavProps = {
  monday: string
  // Lunes de la semana de hoy: fuera de ella sale «Volver a esta semana».
  thisMonday: string
  onWeek: (monday: string) => void
  onThisWeek: () => void
  // Acciones que actúan sobre la semana que se ve (a la derecha de la fila).
  actions?: ReactNode
}

// La semana que se ve y cómo moverse entre semanas.
export function WeekNav({ monday, thisMonday, onWeek, onThisWeek, actions }: WeekNavProps) {
  return (
    <div className="flex flex-col items-center pb-2">
      <div className="flex w-full items-center gap-2">
        <Button type="button" size="icon" variant="ghost" aria-label="Semana anterior" onClick={() => onWeek(addDays(monday, -7))}>
          <ChevronLeft strokeWidth={1.9} aria-hidden />
        </Button>
        <p className="min-w-0 flex-1 text-balance text-center text-body font-[650] tabular-nums">{formatWeekRange(monday)}</p>
        <Button type="button" size="icon" variant="ghost" aria-label="Semana siguiente" onClick={() => onWeek(addDays(monday, 7))}>
          <ChevronRight strokeWidth={1.9} aria-hidden />
        </Button>
        {actions}
      </div>
      {monday !== thisMonday && (
        <Button type="button" variant="ghost" className="text-primary" onClick={onThisWeek}>
          Volver a esta semana
        </Button>
      )}
    </div>
  )
}
