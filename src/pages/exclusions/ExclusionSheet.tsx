import { ChevronDown, X } from 'lucide-react'
import { Dialog } from 'radix-ui'
import { useId, useState } from 'react'
import { Link } from 'react-router'
import { FoodSearchSelect } from '@/components/FoodSearchSelect'
import { SHEET_MOTION, SHEET_OVERLAY } from '@/components/motion'
import { ExclusionSheetSkeleton } from '@/components/screenSkeletons'
import { Segmented } from '@/components/Segmented'
import { Button } from '@/components/ui/button'
import type { FoodExclusion } from '@/lib/foodExclusions'
import { deleteFoodExclusion, saveFoodExclusion } from '@/lib/foodExclusionsData'
import { exclusionPreview, exclusionUse, lowerFirst } from '@/lib/foodExclusionsView'
import { foodPath } from '@/routes/paths'
import { previewLines } from './exclusionText'
import type { ExclusionDataState } from './useExclusionData'

export type ExclusionChange = { foodId: string; previous: FoodExclusion | null; next: FoodExclusion | null }

const SHOWN_PREVIEW = 5
const FIELD_CLASS = 'flex min-h-11 w-full items-center justify-between gap-2 rounded-control border border-field-border bg-background px-3 py-2 text-left text-body'

type Ready = Extract<ExclusionDataState, { status: 'ready' }>
type FormProps = {
  householdId: string
  userId: string
  name: string
  // Quien mira habla de sí; de otra persona, en tercera.
  mine: boolean
  foodId: string
  data: Ready
  // Volver a elegir alimento; solo al marcar uno nuevo.
  onRepick?: () => void
  onSaved: (change: ExclusionChange) => void
}

function ExclusionForm({ householdId, userId, name, mine, foodId, data, onRepick, onSaved }: FormProps) {
  const errorId = useId()
  const previous = data.exclusions.find((item) => item.userId === userId && item.foodId === foodId) ?? null
  const [substituteId, setSubstituteId] = useState(previous?.substituteFoodId ?? '')
  const [mode, setMode] = useState<'none' | 'other'>(previous?.substituteFoodId ? 'other' : 'none')
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const foods = data.view.catalog.foods
  const food = foods.get(foodId)
  if (!food) return <p className="text-body text-muted-foreground">Este alimento ya no existe.</p>

  const use = exclusionUse(data.diets, data.view.catalog, foodId)
  const own = data.exclusions.filter((item) => item.userId === userId)
  // Ya es lo que come en lugar de otra cosa: primero hay que cambiar aquello.
  const standsFor = own.find((item) => item.substituteFoodId === foodId && item.foodId !== foodId)
  const excluded = new Set(own.map((item) => item.foodId))
  const options = [...foods.values()].filter((item) => !item.household && item.id !== foodId && !excluded.has(item.id))
  const chosen = use.isMain || mode === 'other' ? (foods.get(substituteId) ?? null) : null
  const macro = use.role === 'main_carb' ? 'carbs' : 'protein'
  const macroWord = macro === 'carbs' ? 'hidratos' : 'proteína'
  const lacksMacro = use.isMain && chosen !== null && chosen[macro] <= 0
  const preview =
    standsFor || lacksMacro || (mode === 'other' && !chosen) || (use.isMain && !chosen)
      ? []
      : exclusionPreview({ view: data.view, userId, diets: data.diets, foodId, substituteFoodId: chosen?.id ?? null })

  async function save() {
    if ((use.isMain || mode === 'other') && !chosen) {
      setError(use.isMain ? `Elige un alimento: sin él, esos platos se quedan sin ${macroWord}.` : 'Elige un alimento o marca «Nada».')
      return
    }
    setSaving(true)
    const next = { userId, foodId, substituteFoodId: chosen?.id ?? null }
    const result = await saveFoodExclusion(householdId, next)
    setSaving(false)
    if (result.error) return setError(result.error.message)
    onSaved({ foodId, previous, next })
  }

  async function remove() {
    setSaving(true)
    const result = await deleteFoodExclusion(householdId, userId, foodId)
    setSaving(false)
    if (result.error) return setError(result.error.message)
    onSaved({ foodId, previous, next: null })
  }

  const picker = (label: string) => (
    <FoodSearchSelect
      label={label}
      searchLabel="Buscar alimento"
      placeholder="Elige un alimento"
      mercadona={false}
      foods={options}
      value={chosen ? chosen.id : ''}
      errorId={error && !chosen ? errorId : undefined}
      onChange={(value) => {
        // Las opciones de `FoodSearchSelect` llevan el prefijo del alimento propio.
        setSubstituteId(value.replace(/^food:/, ''))
        setError(null)
      }}
    />
  )

  return (
    <>
      <div className="flex min-h-0 flex-col gap-4 overflow-y-auto overscroll-contain">
        <div className="flex flex-col gap-1.5">
          <p className="text-label">Alimento</p>
          {onRepick ? (
            <button type="button" className={`${FIELD_CLASS} focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-solid focus-visible:outline-ring`} onClick={onRepick}>
              <span className="min-w-0 break-words">{food.name}</span>
              <ChevronDown className="size-5 shrink-0 text-muted-foreground" strokeWidth={1.9} aria-hidden />
            </button>
          ) : (
            <p className="text-body font-[650] break-words">{food.name}</p>
          )}
        </div>
        {standsFor ? (
          <p role="alert" className="text-body text-destructive">
            {mine ? 'Ahora es lo que comes' : `Ahora es lo que come ${name}`} en lugar de{' '}
            {lowerFirst(foods.get(standsFor.foodId)?.name ?? 'otro alimento')}. Cambia primero ese.
          </p>
        ) : use.isMain ? (
          <>
            <div className="flex flex-col gap-0.5">
              <p className="text-body font-[650]">
                Es {macro === 'carbs' ? 'el hidrato' : 'la proteína'} de {use.mainCount} {use.mainCount === 1 ? 'plato' : 'platos'}
              </p>
              <p className="text-label font-normal text-muted-foreground">
                {mine ? 'Dinos qué comes en su lugar' : `Dinos qué come ${name} en su lugar`} y calculamos los gramos para que{' '}
                {mine ? 'tomes' : 'tome'} {macro === 'carbs' ? 'los mismos' : 'la misma'}.
              </p>
            </div>
            {picker('En su lugar')}
          </>
        ) : (
          <>
            <Segmented
              label="En su lugar"
              showLabel
              value={mode}
              options={[
                { value: 'none', label: 'Nada' },
                { value: 'other', label: 'Otro alimento' },
              ]}
              onChange={(value) => {
                setMode(value)
                setError(null)
              }}
            />
            {mode === 'other' && picker('Alimento en su lugar')}
          </>
        )}
        {lacksMacro && chosen && (
          <p role="alert" className="text-body text-destructive">
            {chosen.name} no tiene {macroWord} apuntada en su ficha.{' '}
            <Link to={foodPath(chosen.id)} className="inline-flex min-h-11 items-center underline">
              Completarla
            </Link>
          </p>
        )}
        {error && (
          <p id={errorId} role="alert" className="text-body text-destructive">
            {error}
          </p>
        )}
        {preview.length > 0 && (
          <section className="flex flex-col gap-2">
            <h3 className="text-label font-[650]">{mine ? 'Cómo queda tu plato' : 'Cómo queda su plato'}</h3>
            <ul className="flex flex-col divide-y divide-border">
              {preview.slice(0, SHOWN_PREVIEW).map((item) => {
                const { change, effect } = previewLines(item, food, chosen, use.role)
                return (
                  <li key={item.key} className="flex flex-col gap-0.5 py-2">
                    <span className="text-body font-[650] break-words">{item.name}</span>
                    <span className="text-label font-normal break-words tabular-nums">{change}</span>
                    {effect && <span className="text-label font-normal tabular-nums text-muted-foreground">{effect}</span>}
                  </li>
                )
              })}
            </ul>
            {preview.length > SHOWN_PREVIEW && (
              <p className="text-label font-normal text-muted-foreground">y {preview.length - SHOWN_PREVIEW} platos más</p>
            )}
          </section>
        )}
      </div>
      <div className="flex shrink-0 flex-col gap-2">
        {!standsFor && (
          <Button type="button" className="w-full" disabled={saving || lacksMacro} onClick={() => void save()}>
            {saving ? 'Guardando…' : 'Guardar'}
          </Button>
        )}
        {previous && (
          <Button type="button" variant="ghost" className="w-full text-primary" disabled={saving} onClick={() => void remove()}>
            {mine ? 'Vuelvo a comerlo' : 'Vuelve a comerlo'}
          </Button>
        )}
      </div>
    </>
  )
}

type SheetProps = Omit<FormProps, 'data' | 'foodId'> & { foodId: string | null; data: ExclusionDataState; onClose: () => void }

// La hoja de un alimento que no se come: qué va en su lugar y cómo quedan los platos.
export function ExclusionSheet({ foodId, data, onClose, ...form }: SheetProps) {
  return (
    <Dialog.Root open={foodId !== null} onOpenChange={(open) => !open && onClose()}>
      <Dialog.Portal>
        <Dialog.Overlay className={SHEET_OVERLAY} />
        <Dialog.Content
          className={`${SHEET_MOTION} fixed inset-x-0 bottom-0 z-50 mx-auto flex max-h-[85dvh] max-w-[560px] flex-col gap-4 rounded-t-sheet bg-card p-4 pb-[max(1rem,env(safe-area-inset-bottom))] shadow-flotante`}
        >
          <div className="flex items-center justify-between gap-2">
            <Dialog.Title className="min-w-0 text-section break-words">{form.mine ? 'No lo como' : `${form.name} no lo come`}</Dialog.Title>
            <Dialog.Close asChild>
              <Button type="button" size="icon" variant="outline" aria-label="Cerrar">
                <X strokeWidth={1.9} aria-hidden />
              </Button>
            </Dialog.Close>
          </div>
          <Dialog.Description className="sr-only">Elige qué va en su lugar y guarda.</Dialog.Description>
          {data.status === 'loading' && <ExclusionSheetSkeleton />}
          {data.status === 'failed' && (
            <div className="flex flex-col gap-2">
              <p role="alert" className="text-body text-destructive">
                No hemos podido cargar los platos. Inténtalo de nuevo.
              </p>
              <Button type="button" variant="outline" onClick={data.reload}>
                Reintentar
              </Button>
            </div>
          )}
          {data.status === 'ready' && foodId !== null && <ExclusionForm key={foodId} {...form} foodId={foodId} data={data} />}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
