import { useMemo, useState } from 'react'
import { lightDinnerOffer, type Compensation } from '@/lib/compensation'
import type { LightDinner } from '@/lib/compensationApply'
import type { DayView } from '@/lib/dayView'
import { dinnerKey } from '@/lib/lightDinner'
import { fitsFree } from '@/lib/lightDinnerEdit'

// De entrada, sin ninguna precreada que quepa, la hoja monta estas de golpe.
const FIRST_BUILT = 3

// `key` identifica la opción de la lista aunque se haya cambiado a mano; `dinner` es lo que se cenaría con ella.
export type DinnerOption = { key: string; dinner: LightDinner; origin: LightDinner; edited: boolean }

type Session = { scope: string; picked: { key: string; dinner: LightDinner; edited: boolean } | null; shown: string[] | null }

export type LightChoice = {
  // La propuesta con la cena elegida; sin cena ligera que elegir, la de siempre.
  offer: Compensation | null
  own: DinnerOption[]
  built: DinnerOption[]
  selected: DinnerOption | null
  // Hoy tocaría cena ligera, pero no hay ninguna que quepa en lo libre.
  none: boolean
  exhausted: boolean
  // Monta una más y devuelve su clave.
  more: () => string | null
  pick: (option: DinnerOption) => void
  compose: (dinner: LightDinner) => Compensation | null
}

// La elección de cena ligera de «Hoy» (issue 274). Dura lo que la pantalla: nada se guarda hasta aceptar la propuesta.
export function useLightChoice(view: DayView, userId: string, date: string, now: Date, offer: Compensation | null): LightChoice {
  const scope = `${userId}|${date}`
  const [stored, setStored] = useState<Session>({ scope, picked: null, shown: null })
  const session = stored.scope === scope ? stored : { scope, picked: null, shown: null }
  const needed = offer !== null
  const dinners = useMemo(
    () => (needed ? lightDinnerOffer(view, userId, date, now) : null),
    [needed, view, userId, date, now],
  )

  const builtByKey = new Map((dinners?.built ?? []).map((dinner) => [dinnerKey(dinner), dinner]))
  const first = dinners && dinners.own.length === 0 ? [...builtByKey.keys()].slice(0, FIRST_BUILT) : []
  const kept = (session.shown ?? []).filter((key) => builtByKey.has(key))
  const shown = session.shown !== null && (kept.length > 0 || first.length === 0) ? kept : first

  const option = (origin: LightDinner): DinnerOption => {
    const key = dinnerKey(origin)
    const { picked } = session
    return picked?.key === key && picked.edited && fitsFree(view, picked.dinner)
      ? { key, origin, dinner: picked.dinner, edited: true }
      : { key, origin, dinner: origin, edited: false }
  }
  const own = (dinners?.own ?? []).map(option)
  const built = shown.map((key) => option(builtByKey.get(key)!))
  const listed = [...own, ...built]
  const selected = listed.find((item) => item.key === session.picked?.key) ?? listed[0] ?? null
  const compose = (dinner: LightDinner) => dinners?.compose(dinner) ?? null

  return {
    offer: selected ? (compose(selected.dinner) ?? offer) : offer,
    own,
    built,
    selected,
    none: dinners !== null && dinners.own.length === 0 && dinners.built.length === 0,
    exhausted: shown.length >= builtByKey.size,
    more: () => {
      const next = [...builtByKey.keys()].find((key) => !shown.includes(key)) ?? null
      if (next) setStored({ ...session, shown: [...shown, next] })
      return next
    },
    pick: ({ key, dinner, edited }) => setStored({ ...session, shown, picked: { key, dinner, edited } }),
    compose,
  }
}
