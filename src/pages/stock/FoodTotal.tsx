import { Badge } from '@/components/ui/badge'
import { LOCATION_LABEL, type StorageLocation } from '@/lib/catalogLabels'
import { formatDecimal } from '@/lib/decimal'
import { foodPack } from '@/lib/foodPack'
import { groupQuantityText, openDeadlineText, openedText, openState, type FoodStockGroup } from '@/lib/stockView'
import { LOCATION_ICON } from './locationView'

const PLACE_ORDER: StorageLocation[] = ['fridge', 'freezer', 'pantry']

// En la ficha el total y sus partes van en gramos («1.420 g»), para que se sumen de un vistazo.
function amountText(group: FoodStockGroup): string {
  const text = groupQuantityText(group)
  return text.endsWith(' kg') ? `${formatDecimal(group.total, 0)} g` : text
}

// «630 g» → la cifra y, aparte, su unidad en pequeño.
function Amount({ text, className, unitClass }: { text: string; className: string; unitClass: string }) {
  const [value, ...unit] = text.split(' ')
  return (
    <p className={className}>
      {value}
      {unit.length > 0 && <small className={`${unitClass} tracking-normal text-muted-foreground`}> {unit.join(' ')}</small>}
    </p>
  )
}

// Lo que hay en un sitio: su cantidad y, debajo, desde cuándo está abierto o cuántos envases son.
function Place({ group, location, today }: { group: FoodStockGroup; location: StorageLocation; today: string }) {
  const items = group.items.filter((item) => item.location === location)
  const here = { ...group, items, total: items.reduce((sum, item) => sum + item.quantity, 0) }
  // El abierto más antiguo es el que corre prisa.
  const openedOn = items.flatMap((item) => (item.openedOn === null ? [] : [item.openedOn])).sort()[0]
  const state = openedOn === undefined ? null : openState(openedOn, group.food?.openDays ?? null, today)
  // Lo que va «por envase» ya se cuenta en envases arriba: no se repite.
  const countsPacks = group.food?.stockMode === 'by_pack' && foodPack(group.food) !== null
  const Icon = LOCATION_ICON[location]
  return (
    <li className="flex flex-col items-start gap-1 rounded-inner bg-secondary p-2.5">
      <p className="flex items-center gap-1.5 text-label text-muted-foreground">
        <Icon className="size-4 shrink-0" strokeWidth={1.9} aria-hidden />
        {LOCATION_LABEL[location]}
      </p>
      <Amount text={amountText(here)} className="text-quantity" unitClass="text-xs font-semibold" />
      {openedOn !== undefined && (
        <Badge variant={state?.perishable && state.urgent ? 'warning' : 'default'} className="bg-card data-[variant=warning]:bg-warning-soft">
          {openedText(openedOn, today)}
          {state?.urgent && state.deadline !== null && ` · ${openDeadlineText(state.deadline, today)}`}
        </Badge>
      )}
      {/* Con un abierto y nada más, la etiqueta basta; con varios, se dice que no todo está abierto. */}
      {!countsPacks && (openedOn === undefined || items.length > 1) && (
        <p className="text-xs text-muted-foreground">{items.length === 1 ? '1 envase' : `${items.length} envases`}</p>
      )}
    </li>
  )
}

// El total en casa, como protagonista de la ficha, y un panel por sitio si hay más de uno
// (con uno solo repetiría el total: el sitio ya va bajo el nombre).
export function FoodTotal({ group, today }: { group: FoodStockGroup; today: string }) {
  return (
    <>
      <Amount
        text={amountText(group)}
        className="text-[44px] leading-none font-extrabold tracking-[-0.03em] tabular-nums"
        unitClass="text-[18px] font-[650]"
      />
      {group.locations.length > 1 && (
        <ul aria-label="Dónde está" className="grid grid-cols-2 gap-2">
          {PLACE_ORDER.filter((location) => group.locations.includes(location)).map((location) => (
            <Place key={location} group={group} location={location} today={today} />
          ))}
        </ul>
      )}
    </>
  )
}
