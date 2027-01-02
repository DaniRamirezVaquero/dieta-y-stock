import { TriangleAlert } from 'lucide-react'
import { useEffect, useRef, type ReactNode } from 'react'
import { CheckboxRow } from '@/components/CheckboxRow'
import { Field } from '@/components/Field'
import { Segmented } from '@/components/Segmented'
import { CATEGORY_LABEL, KEEPING_LABEL, LOCATION_LABEL, STORE_LABEL, options } from '@/lib/catalogLabels'
import { isBlankMacros } from '@/lib/foodData'
import { withStockProposal, type FoodDraft, type FoodField } from '@/lib/foods'
import { kcalFromMacros, kcalMismatch, parseDecimal } from '@/lib/nutrition'
import { isAlcoholName } from '@/lib/stockDefaults'
import { FoodMoreSettings } from './FoodMoreSettings'
import { FoodNameSearch } from './FoodNameSearch'
import { MacroFields } from './MacroFields'
import { MercadonaSection } from './MercadonaSection'
import { MacroLookupNotice } from './MacroLookupNotice'
import { StockModeSection } from './StockModeSection'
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
// Campos de la ficha que, si fallan al guardar, obligan a abrirla desde el paso de búsqueda.
const FICHA_FIELDS = ['kcal', 'protein', 'carbs', 'fat', 'packName', 'packGrams', 'unitName', 'unitGrams'] as const
const SEARCH_HINT = 'Lo buscamos en tus alimentos y en Mercadona.'

// Aviso (no bloqueo) si las kcal no cuadran con las macros escritas.
function kcalWarning(draft: FoodDraft, hasAlcohol: boolean): number | null {
  const kcal = parseDecimal(draft.kcal)
  const protein = parseDecimal(draft.protein)
  const carbs = parseDecimal(draft.carbs)
  const fat = parseDecimal(draft.fat)
  if (kcal === null || protein === null || carbs === null || fat === null) return null
  return kcalMismatch({ kcal, protein, carbs, fat }, hasAlcohol) ? kcalFromMacros({ protein, carbs, fat }) : null
}

// «Lleva alcohol» (#473): lo marcado, o lo que propone el nombre mientras no se toque. Solo se ofrece si está marcado,
// si el nombre lo propone o si las kcal pasan de las de los macros y no cuadran.
function alcoholField(draft: FoodDraft) {
  const byName = isAlcoholName(draft.name)
  const checked = draft.hasAlcohol ?? byName
  const kcal = parseDecimal(draft.kcal)
  const protein = parseDecimal(draft.protein)
  const carbs = parseDecimal(draft.carbs)
  const fat = parseDecimal(draft.fat)
  const cooked = protein === null || carbs === null || fat === null ? null : kcalFromMacros({ protein, carbs, fat })
  const over =
    kcal !== null && cooked !== null && kcal > cooked && kcalMismatch({ kcal, protein: protein!, carbs: carbs!, fat: fat! })
  const detail =
    cooked === null
      ? 'En una receta no cuenta el alcohol'
      : `En una receta no cuenta: ${Math.min(cooked, Math.round(kcal ?? cooked))} kcal por 100 g`
  return { checked, visible: checked || byName || over, detail }
}

type FoodFieldsProps = {
  draft: FoodDraft
  onChange: (change: Partial<FoodDraft>) => void
  // id del mensaje de error si ese campo es el que falla.
  invalid: (field: FoodField) => string | undefined
  // Se pinta justo debajo del nombre (p. ej. un aviso de alimentos parecidos).
  nameNotice?: ReactNode
  // Alimento nuevo: el nombre es un buscador (tus alimentos y Mercadona) y la ficha se abre al elegir, crear a mano o sin resultados.
  nameSearch?: NameSearchConfig
  // La ficha llega con un producto elegido (desde un desplegable): sus macros se piden al abrirla.
  macrosFromProduct?: boolean
  // Casa del alimento: con ella, la ficha de un alimento guardado deja añadir más productos que sirvan (fase 34 C).
  householdId?: string
  // La barra de «Guardar»: no se pinta mientras se busca por nombre, para no tapar «Crear a mano».
  footer?: ReactNode
  // Grupo extra al final de «Más ajustes».
  moreExtra?: ReactNode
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
  footer,
  moreExtra,
}: FoodFieldsProps) {
  // Un alimento nuevo propone «Cómo se gasta» y «Abierto dura» mientras la persona no los toque.
  const defaults = useFoodDefaults(draft, (patch) => onChange(withStockProposal(draft, patch)))
  const change = defaults.change
  const alcohol = alcoholField(draft)
  const calculated = kcalWarning(draft, alcohol.checked)
  const mercadona = useMercadonaProduct(draft, change)
  // Una sola vez al abrir (StrictMode monta dos): después manda lo que haga la persona.
  const macrosAsked = useRef(false)
  useEffect(() => {
    if (!macrosFromProduct || macrosAsked.current) return
    macrosAsked.current = true
    if (draft.mercadonaProduct && isBlankMacros(draft)) void mercadona.bringMacros(draft.mercadonaProduct)
  }, [macrosFromProduct, draft, mercadona])
  const { active: searching, search, linkTo, setRest, open } = useFoodNameStep(draft, nameSearch, FICHA_FIELDS.some((field) => invalid(field) !== undefined))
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
              <h2 className="text-section">Por 100 g tal como se compra</h2>
              <MacroLookupNotice
                state={lookup.state}
                onChoose={lookup.choose}
                onUndo={lookup.undo}
                onDismiss={lookup.dismiss}
              />
              <p className="text-label font-normal text-muted-foreground">Los cuatro son obligatorios. En gramos, salvo las kcal.</p>
              <MacroFields draft={draft} onChange={change} invalid={invalid} />
              {alcohol.visible && (
                <CheckboxRow
                  label="Lleva alcohol"
                  detail={alcohol.detail}
                  checked={alcohol.checked}
                  onChange={(hasAlcohol) => change({ hasAlcohol })}
                />
              )}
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
                twoColumns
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
            <StockModeSection draft={draft} onChange={change} invalid={invalid} />
            <FoodMoreSettings draft={draft} onChange={change} invalid={invalid} extra={moreExtra} />
          </div>
        </>
      )}
      {/* Mientras se busca solo sale si hay un error que enseñar (Intro con el nombre vacío). */}
      {(!searching || invalid('name') !== undefined) && footer}
    </>
  )
}
