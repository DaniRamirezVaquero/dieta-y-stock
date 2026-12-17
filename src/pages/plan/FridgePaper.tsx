import { isoWeekday } from '@/lib/dates'
import { MEAL_LABEL, WEEKDAY_LABEL } from '@/lib/dietLabels'
import { fridgeSheetRange, type FridgeMeal, type FridgeSheet } from '@/lib/fridgeSheet'
import { cn } from '@/lib/utils'

function Cell({ meal }: { meal: FridgeMeal | null }) {
  return (
    <td className={cn('px-3.5', !meal || meal.free ? 'text-[20px] font-semibold text-muted-foreground' : 'text-[22px] leading-tight font-[650]')}>
      <span className="line-clamp-4 break-words">{meal?.text ?? '—'}</span>
    </td>
  )
}

// La hoja A4 de la nevera: solo existe al imprimir. Sin fondos de color (no se imprimen y gastan tinta): hasta la
// tapa del táper de la marca son bordes. La altura es la de la página, con tope de A4, para llenarla sin pasar a otra.
export function FridgePaper({ monday, sheet }: { monday: string; sheet: FridgeSheet }) {
  return (
    <section data-fridge-paper className="hidden h-[100vh] max-h-[296mm] flex-col px-14 pt-14 pb-12 text-foreground tabular-nums print:flex">
      <header className="flex items-end justify-between gap-6 border-b-[3px] border-primary pb-3.5">
        {/* El título no encoge: con un nombre de dieta largo es el nombre el que baja de línea. */}
        <div className="shrink-0">
          <h1 className="text-[40px] leading-none font-extrabold tracking-[-0.025em]">Qué comemos esta semana</h1>
          <p className="mt-2 text-lg font-[650] text-muted-foreground">{fridgeSheetRange(monday)}</p>
        </div>
        <p className="flex max-w-40 min-w-0 items-center gap-2.5 text-[13px] leading-tight font-[650] text-primary">
          <span aria-hidden className="relative h-[18px] w-[22px] shrink-0 rounded-[6px] border-[2.5px] border-primary before:absolute before:-inset-x-1 before:-top-1.5 before:rounded-[3px] before:border-t-4 before:border-primary" />
          <span className="min-w-0 break-words">{sheet.dietNames}</span>
        </p>
      </header>
      <table className="mt-[18px] w-full flex-1 table-fixed border-collapse text-left">
        <thead>
          <tr className="h-8 text-sm tracking-[0.08em] text-muted-foreground uppercase">
            <th className="w-[132px] align-top">
              <span className="sr-only">Día</span>
            </th>
            <th scope="col" className="px-3.5 pb-2.5 align-top font-bold">{MEAL_LABEL.lunch}</th>
            <th scope="col" className="px-3.5 pb-2.5 align-top font-bold">{MEAL_LABEL.dinner}</th>
          </tr>
        </thead>
        <tbody>
          {sheet.days.map((day) => (
            <tr key={day.date} className="h-[112px] border-y-[1.5px]">
              <th scope="row" className="text-2xl leading-none font-extrabold tracking-[-0.01em]">
                {WEEKDAY_LABEL[isoWeekday(day.date)]}
                <span className="mt-1 block text-[15px] font-semibold tracking-normal text-muted-foreground">{Number(day.date.slice(8))}</span>
              </th>
              <Cell meal={day.lunch} />
              <Cell meal={day.dinner} />
            </tr>
          ))}
        </tbody>
      </table>
      <footer className="mt-3.5 flex justify-between text-xs text-muted-foreground">
        <span>Las cantidades de cada día están en la app.</span>
        <span>Dieta y Stock</span>
      </footer>
    </section>
  )
}
