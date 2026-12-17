import { TriangleAlert } from 'lucide-react'
import { useEffect, useRef, type ReactNode } from 'react'
import { Field } from '@/components/Field'
import { Segmented } from '@/components/Segmented'
import { CATEGORY_LABEL, KEEPING_LABEL, LOCATION_LABEL, STORE_LABEL, options } from '@/lib/catalogLabels'
import { isBlankMacros } from '@/lib/foodData'
import { withStockProposal, type FoodDraft, type FoodField } from '@/lib/foods'
import { kcalFromMacros, kcalMismatch, parseDecimal } from '@/lib/nutrition'
import { FoodMoreSettings } from './FoodMoreSettings'
import { FoodNameSearch } from './FoodNameSearch'
import { MercadonaSection } from './MercadonaSection'
import { MacroLookupNotice } from './MacroLookupNotice'
import { SuggestDataButton } from './SuggestDataButton'
import { useFoodDefaults } from './useFoodDefaults'
import { useFoodMacroLookup } from './useFoodMacroLookup'
import { useFoodNameStep, type NameSearchConfig } from './useFoodNameStep'
import { useMercadonaProduct } from './useMercadonaProduct'

const CATEGORY_OPTIONS = options(CATEGORY_LABEL)
const STORE_OPTIONS = options(STORE_LABEL)
const LOCATION_OPTIONS = options(LOCATION_LABEL)
const CATEGORY_PROPOSED = 'Propuesto por sus macros'
const LOCATION_PROPOSED = 'Propuesto por su tipo y tienda'
const MACRO_FIELDS = ['kcal', 'protein', 'carbs', 'fat'] as const
const SEARCH_HINT = 'Lo buscamos en tus alimentos y en Mercadona.'

// Aviso (no bloqueo) si las kcal no cuadran con las macros escritas.
function kcalWarning(draft: FoodDraft): number | null {
  const kcal = parseDecimal(draft.kcal)
  const protein = parseDecimal(draft.protein)
  const carbs = parseDecimal(draft.carbs)
  const fat = parseDecimal(draft.fat)
  if (kcal === null || protein === null || carbs === null || fat === null) return null
  return kcalMismatch({ kcal, protein, carbs, fat }) ? kcalFromMacros({ protein, carbs, fat }) : null
}

type FoodFieldsProps = {
  draft: FoodDraft
  onChange: (change: Partial<FoodDraft>) => void
  // id del mensaje de error si ese campo es el que falla.
  invalid: (field: FoodField) => string | undefined
  // false al importar una dieta: import_diet no guarda «Cómo se gasta» y la elección se perdería.
  // Se pinta justo debajo del nombre (p. ej. un aviso de alimentos parecidos).
  nameNotice?: ReactNode
  // Alimento nuevo: el nombre es un buscador (tus alimentos y Mercadona) y la ficha se abre al elegir, crear a mano o sin resultados.
  nameSearch?: NameSearchConfig
  // La ficha llega con un producto elegido (desde un desplegable): sus macros se piden al abrirla.
  macrosFromProduct?: boolean
  // Casa del alimento: con ella, la ficha de un alimento guardado deja añadir más productos que sirvan (fase 34 C).
  householdId?: string
}

// Zona de aviso siempre montada que no ocupa hueco vacía. Las de junto a cada control no se anuncian: ya lo hace el
// resumen de debajo de los macros, que es lo que está a la vista mientras se escriben.
function Proposed({ show, live = false, children }: { show: boolean; live?: boolean; children: string }) {
  return (
    <p aria-live={live ? 'polite' : undefined} className="text-label font-normal text-muted-foreground empty:hidden">
      {show ? children : null}
    </p>
  )
}

// «Propuesto por sus macros: Proteína · Nevera.»; vacío si no se ha propuesto nada.
function macrosProposal(draft: FoodDraft, category: boolean, location: boolean): string {
  const parts = [category && CATEGORY_LABEL[draft.category], location && LOCATION_LABEL[draft.location]].filter(Boolean)
  return parts.length > 0 ? `${CATEGORY_PROPOSED}: ${parts.join(' · ')}.` : ''
}

const lowerFirst = (text: string) => text.charAt(0).toLowerCase() + text.slice(1)

export function FoodFields({
  draft,
  onChange,
  invalid,
  nameNotice,
  nameSearch,
  macrosFromProduct = false,
  householdId,
}: FoodFieldsProps) {
  // Un alimento nuevo propone «Cómo se gasta» y «Abierto dura» mientras la persona no los toque.
  const defaults = useFoodDefaults(draft, (patch) => onChange(withStockProposal(draft, patch)))
  const change = defaults.change
  const calculated = kcalWarning(draft)
  const mercadona = useMercadonaProduct(draft, change)
  // Una sola vez al abrir (StrictMode monta dos): después manda lo que haga la persona.
  const macrosAsked = useRef(false)
  useEffect(() => {
    if (!macrosFromProduct || macrosAsked.current) return
    macrosAsked.current = true
    if (draft.mercadonaProduct && isBlankMacros(draft)) void mercadona.bringMacros(draft.mercadonaProduct)
  }, [macrosFromProduct, draft, mercadona])
  const { active: searching, search, linkTo, setRest, open } = useFoodNameStep(draft, nameSearch, MACRO_FIELDS.some((field) => invalid(field) !== undefined))
  const lookup = useFoodMacroLookup(draft, change, !searching)
  return (
    <>
      <Field
        label="Nombre"
        hint={searching ? SEARCH_HINT : undefined}
        maxLength={80}
        autoComplete="off"
        errorId={invalid('name')}
        value={draft.name}
        onChange={(event) => change({ name: event.target.value })}
      />
      {searching ? (
        <FoodNameSearch
          search={search}
          onChooseProduct={(product) => {
            mercadona.choose(product, { useProductName: true })
            open('product')
          }}
          onManual={() => open('manual')}
          linkTo={linkTo}
        />
      ) : (
        <>
          {nameNotice}
          <div ref={setRest} className="contents">
            <MercadonaSection draft={draft} mercadona={mercadona} householdId={householdId} />
            <div className="flex flex-col gap-1.5">
              <Segmented
                label="Tipo"
                showLabel
                options={CATEGORY_OPTIONS}
                value={draft.category}
                onChange={defaults.onCategory}
              />
              <Proposed show={defaults.categoryProposed}>{CATEGORY_PROPOSED}</Proposed>
            </div>
            <div className="flex flex-col gap-2">
              <h2 className="text-section">Por 100 g en crudo</h2>
              <MacroLookupNotice
                state={lookup.state}
                onChoose={lookup.choose}
                onUndo={lookup.undo}
                onDismiss={lookup.dismiss}
              />
              <div className="grid grid-cols-2 gap-2">
                <Field
                  label="Kcal"
                  inputMode="decimal"
                  autoComplete="off"
                  className="tabular-nums"
                  errorId={invalid('kcal')}
                  value={draft.kcal}
                  onChange={(event) => change({ kcal: event.target.value })}
                />
                <Field
                  label="Proteína (g)"
                  inputMode="decimal"
                  autoComplete="off"
                  className="tabular-nums"
                  errorId={invalid('protein')}
                  value={draft.protein}
                  onChange={(event) => change({ protein: event.target.value })}
                />
                <Field
                  label="Hidratos (g)"
                  inputMode="decimal"
                  autoComplete="off"
                  className="tabular-nums"
                  errorId={invalid('carbs')}
                  value={draft.carbs}
                  onChange={(event) => change({ carbs: event.target.value })}
                />
                <Field
                  label="Grasa (g)"
                  inputMode="decimal"
                  autoComplete="off"
                  className="tabular-nums"
                  errorId={invalid('fat')}
                  value={draft.fat}
                  onChange={(event) => change({ fat: event.target.value })}
                />
              </div>
              <Proposed show live>
                {macrosProposal(draft, defaults.categoryProposed, defaults.locationProposed)}
              </Proposed>
              {calculated !== null && (
                <p
                  role="status"
                  className="flex items-start gap-2 rounded-card bg-warning-soft p-3 text-body text-warning-foreground"
                >
                  <TriangleAlert className="mt-0.5 size-5 shrink-0" strokeWidth={1.9} aria-hidden />
                  <span>
                    <strong>Las kcal no cuadran</strong> con las macros (≈ {calculated} kcal). Revísalas si no es un
                    caso especial.
                  </span>
                </p>
              )}
              <SuggestDataButton draft={draft} onChange={change} searchPending={lookup.pending} />
            </div>
            <div className="flex flex-col gap-1.5">
              <Segmented
                label="Dónde se compra"
                showLabel
                options={STORE_OPTIONS}
                value={draft.store}
                onChange={(store) => change({ store })}
              />
              <Proposed show={defaults.keepingProposed} live>
                {`Propuesto por su tienda: ${lowerFirst(KEEPING_LABEL[draft.keeping])}.`}
              </Proposed>
            </div>
            <div className="flex flex-col gap-1.5">
              <Segmented
                label="Dónde se guarda"
                showLabel
                options={LOCATION_OPTIONS}
                value={draft.location}
                onChange={defaults.onLocation}
              />
              <Proposed show={defaults.locationProposed}>{LOCATION_PROPOSED}</Proposed>
            </div>
            <FoodMoreSettings draft={draft} onChange={change} invalid={invalid} />
          </div>
        </>
      )}
    </>
  )
}
