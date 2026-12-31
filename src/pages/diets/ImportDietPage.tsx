import { useCallback, useEffect, useId, useMemo, useState } from 'react'
import { useNavigate } from 'react-router'
import { useAuth } from '@/auth/useAuth'
import { BackLink } from '@/components/BackLink'
import { PageHeader } from '@/components/PageHeader'
import { slideIn } from '@/components/motion'
import { useSlideDirection } from '@/components/slideDirection'
import { useAutoImport } from '@/import/useAutoImport'
import { ImportDietSkeleton } from '@/components/screenSkeletons'
import { todayISO } from '@/lib/dates'
import { proposeImportDrink } from '@/lib/dietChoices'
import { applyGenerics } from '@/lib/dietGenerics'
import { allFoods, buildImportDraft, type Catalog, type ImportDraft, type NewFood } from '@/lib/dietImport'
import { reuseLookalikeDishes } from '@/lib/dietDishLookalikes'
import { createMissingDishes, undoOtherDish, useOtherDish as switchToOtherDish } from '@/lib/dietMissingDishes'
import { createMissingFoods, replaceNewFood, undoOtherFood, useOtherFood as switchToOtherFood } from '@/lib/dietProblems'
import { toImportPayload } from '@/lib/dietPayload'
import { buildDietPrompt } from '@/lib/dietPrompt'
import { discardAgentDraft, fetchAgentDraft, type AgentDraft } from '@/lib/dietAgentDraft'
import { clearStoredDraft, readStoredDraft, storeDraft } from '@/lib/dietImportDraftStore'
import { inspectDietJson } from '@/lib/dietJsonStatus'
import { parseDietText, type DietFile } from '@/lib/dietSchema'
import { fetchDiets, fetchLatestDrink, importDiet, type DietSummary, type LatestDrink } from '@/lib/diets'
import { fetchDishes, type DishDraft } from '@/lib/dishes'
import { ensureGenericFoods, fetchFoods, loadStarterCatalog } from '@/lib/foods'
import type { FailureDetail } from '@/lib/result'
import { saveProposedChoices } from '@/lib/dietProposedChoices'
import { ROUTES, dietChoicesPath, dietPath } from '@/routes/paths'
import { DIET_SAVED, FROM_IMPORT } from './dietArrival'
import { AgentDraftCard } from './import/AgentDraftCard'
import { NewDishEditor } from './import/NewDishEditor'
import { NewFoodEditor } from './import/NewFoodEditor'
import { NEW_FOODS_SECTION_ID } from './import/NewFoodsSection'
import { NEW_UNITS_SECTION_ID } from './import/NewUnitsReview'
import { PasteStep } from './import/PasteStep'
import { ResumeDraftCard } from './import/ResumeDraftCard'
import { StarterCatalogCard } from './import/StarterCatalogCard'
import { UploadCard } from './import/UploadCard'
import { PROBLEMS_PANEL_ID } from './import/ProblemsPanel'
import { ReviewStep } from './import/ReviewStep'
import { useFoodDataCard } from './import/useFoodDataCard'
import { useHiddenChoices } from './import/useHiddenChoices'

// Lo pegado sobrevive a salir de la pantalla y a cerrar la app (p. ej. al ir a Alimentos) hasta que se guarda la dieta;
// el borrador de la revisión se guarda aparte (`dietImportDraftStore`) y se ofrece retomarlo.
const PASTE_STORAGE_KEY = 'diet-import-text'

function readStoredText(): string {
  try {
    return localStorage.getItem(PASTE_STORAGE_KEY) ?? ''
  } catch {
    return ''
  }
}
function storeText(text: string) {
  try {
    if (text === '') localStorage.removeItem(PASTE_STORAGE_KEY)
    else localStorage.setItem(PASTE_STORAGE_KEY, text)
  } catch {
    // Sin almacenamiento (modo privado): se pierde al salir, nada más.
  }
}

const LOAD_ERROR = 'No hemos podido preparar la importación. Vuelve a intentarlo en un momento.'

type View = { kind: 'paste' } | { kind: 'review' } | { kind: 'dish'; id: string } | { kind: 'food'; id: string }
// Lo hondo que está cada paso: avanzar entra por la derecha y volver, por la izquierda.
const STEP_DEPTH: Record<View['kind'], number> = { paste: 0, review: 1, dish: 2, food: 2 }

type Loaded = { catalog: Catalog; diets: DietSummary[]; latestDrink: LatestDrink | null }

// El catálogo con el que se importa lleva los genéricos de grupo. En uno vacío no se crean: taparían la tarjeta del
// catálogo inicial, que ya los trae. Si fallan, la importación sigue sin ellos.
async function fetchImportFoods(householdId: string): ReturnType<typeof fetchFoods> {
  const foods = await fetchFoods(householdId)
  if (!foods.data || foods.data.length === 0) return foods
  const ensured = await ensureGenericFoods(householdId)
  if (ensured.error) return foods
  // Se relee aunque no haya creado ninguno: puede haber añadido «tostada», o haberlos creado otra llamada a la vez.
  const reread = await fetchFoods(householdId)
  return reread.data ? reread : foods
}

// Una sola vez por borrador: los alimentos que no casan se crean ya (sin datos si la IA no los dio).
// Los platos que faltan también: nuevos y vacíos, a completar o cambiar por otro.
// El café con leche se propone aquí y se confirma en «Elige tus opciones».
function draftFor(file: DietFile, from: Loaded): ImportDraft {
  const { file: generic, grouped } = applyGenerics(file, from.catalog)
  const built = buildImportDraft(generic, from.catalog, { today: todayISO(), hasPreviousDiet: from.diets.length > 0 })
  const draft = reuseLookalikeDishes(createMissingDishes(createMissingFoods(built, from.catalog), from.catalog), from.catalog)
  return { ...draft, grouped, breakfastDrink: proposeImportDrink(from.catalog.foods, from.latestDrink) }
}

const STARTER_READ_FAILED = 'Ya está cargado, pero no hemos podido leerlo. Vuelve a intentarlo.'
const REMATCH_HINT = 'Se rehace la revisión: perderás los cambios que hayas hecho aquí.'

// Solo orquesta: la lógica vive en src/lib/diet*.ts y las vistas en ./import.
export function ImportDietPage() {
  const auth = useAuth()
  const householdId = auth.status === 'signedIn' ? auth.membership?.householdId : undefined
  const navigate = useNavigate()
  const errorId = useId()
  const [loaded, setLoaded] = useState<Loaded | null>(null)
  const [loadFailed, setLoadFailed] = useState(false)
  const [text, setText] = useState(readStoredText)
  const [pasteOpen, setPasteOpen] = useState(() => readStoredText() !== '')
  const [draft, setDraft] = useState<ImportDraft | null>(null)
  // Revisión a medias de otra visita: se ofrece retomarla en el paso de pegar.
  const [resumable, setResumable] = useState(readStoredDraft)
  // Dieta que dejó el agente por el MCP: se ofrece revisarla en el paso de pegar. Si falla la lectura, simplemente no sale.
  const [agentDraft, setAgentDraft] = useState<AgentDraft | null>(null)
  // El borrador tal como salió del texto: lo que difiera son cambios hechos a mano. null = retomado con cambios, de base desconocida.
  const [baseline, setBaseline] = useState<string | null>(null)
  const [view, setView] = useState<View>({ kind: 'paste' })
  // Fila de la revisión (plato o alimento) que se abrió para editar: al volver se enfoca.
  const [returnId, setReturnId] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [savingMode, setSavingMode] = useState<'propose' | 'choose' | null>(null)
  const [error, setError] = useState<FailureDetail | null>(null)
  const [loadingStarter, setLoadingStarter] = useState(false)
  const [starterError, setStarterError] = useState<string | null>(null)
  const [starterStored, setStarterStored] = useState(false)
  const { state: importState, consume } = useAutoImport()
  const stepDirection = useSlideDirection(STEP_DEPTH[view.kind])
  // Abre la revisión con un borrador recién hecho del texto: lo que cambie después son cambios de la persona.
  const openReview = useCallback((next: ImportDraft) => {
    setError(null)
    setDraft(next)
    setBaseline(JSON.stringify(next))
    setView({ kind: 'review' })
  }, [])
  const foodData = useFoodDataCard(draft, loaded?.catalog, (next) => {
    setError(null)
    setDraft(next)
  })
  const hiddenChoices = useHiddenChoices(householdId, draft, loaded?.diets ?? [])

  useEffect(() => {
    if (!householdId) return
    let ignore = false
    Promise.all([
      fetchImportFoods(householdId),
      fetchDishes(householdId),
      fetchDiets(householdId),
      fetchLatestDrink(householdId),
    ]).then(([foods, dishes, diets, drink]) => {
      if (ignore) return
      if (!foods.data || !dishes.data || !diets.data || drink.error) {
        setLoadFailed(true)
        return
      }
      setLoaded({ catalog: { foods: foods.data, dishes: dishes.data }, diets: diets.data, latestDrink: drink.data })
    })
    return () => {
      ignore = true
    }
  }, [householdId])

  useEffect(() => {
    if (!householdId) return
    let ignore = false
    void fetchAgentDraft(householdId).then(({ data }) => {
      if (!ignore) setAgentDraft(data)
    })
    return () => {
      ignore = true
    }
  }, [householdId])

  // La importación con Gemini la conduce el proveedor del layout: acabe con esta pantalla abierta o no, aquí se recoge el resultado.
  const armFoodData = foodData.arm
  useEffect(() => {
    if (!loaded) return
    if (importState.phase === 'ready') {
      setText(importState.json)
      storeText(importState.json)
      openReview(draftFor(importState.file, loaded))
      // Si quedan datos por completar, se piden solos (cuando acaben las búsquedas por nombre).
      armFoodData()
      consume()
    } else if (importState.phase === 'failed') {
      // Si Gemini falla (cupo agotado, sin respuesta…), el flujo manual se abre solo.
      setPasteOpen(true)
      if (importState.partialJson) {
        setText(importState.partialJson)
        storeText(importState.partialJson)
      }
    }
  }, [importState, loaded, consume, armFoodData, openReview])

  const viewKey = view.kind === 'dish' || view.kind === 'food' ? `${view.kind}:${view.id}` : view.kind
  useEffect(() => {
    window.scrollTo(0, 0)
  }, [viewKey])

  // La revisión se guarda en cada cambio: salir de la pantalla o cerrar la app no la pierde.
  const edited = useMemo(() => draft !== null && (baseline === null || JSON.stringify(draft) !== baseline), [draft, baseline])
  useEffect(() => {
    if (draft && view.kind !== 'paste') storeDraft(text, draft, edited)
  }, [draft, edited, text, view.kind])

  const jsonStatus = useMemo(() => inspectDietJson(text), [text])
  const prompt = useMemo(() => (loaded ? buildDietPrompt(loaded.catalog) : ''), [loaded])

  if (!householdId) return null

  if (loadFailed) {
    return (
      <>
        <BackLink to={ROUTES.diets} label="Dietas" />
        <p role="alert" className="text-body text-destructive">
          {LOAD_ERROR}
        </p>
      </>
    )
  }
  if (!loaded) {
    return (
      <>
        <BackLink to={ROUTES.diets} label="Dietas" />
        <PageHeader title="Importar dieta" subtitle="Sube el PDF, el Word o el JSON." />
        <ImportDietSkeleton />
      </>
    )
  }
  const { catalog, diets, latestDrink } = loaded

  function handleReview() {
    if (jsonStatus.kind !== 'valid') return
    openReview(draftFor(jsonStatus.file, { catalog, diets, latestDrink }))
  }

  // Un .json subido en el selector del PDF: si es válido se revisa directamente; si no, queda en el cuadro con su aviso.
  function handleJsonFile(content: string) {
    handleTextChange(content)
    setPasteOpen(true)
    const status = inspectDietJson(content)
    if (status.kind !== 'valid') return
    openReview(draftFor(status.file, { catalog, diets, latestDrink }))
  }

  // La dieta del agente entra como un JSON pegado; el borrador del servidor se quita al abrirla (queda la revisión local).
  function handleAgentReview() {
    if (!agentDraft || !householdId) return
    handleJsonFile(agentDraft.text)
    setAgentDraft(null)
    void discardAgentDraft(householdId)
  }
  function handleAgentDiscard() {
    if (!householdId) return
    setAgentDraft(null)
    void discardAgentDraft(householdId)
  }

  // Carga el catálogo inicial; en la revisión, además rehace el borrador desde el texto con el catálogo nuevo.
  async function handleLoadStarter(rematch: boolean) {
    if (!householdId || !loaded) return
    setLoadingStarter(true)
    setStarterError(null)
    // Si ya está cargado en el servidor y solo falló la lectura, reintentar solo relee: no se vuelve a cargar.
    if (!starterStored) {
      const result = await loadStarterCatalog(householdId)
      if (result.error) {
        setLoadingStarter(false)
        setStarterError(result.error.message)
        return
      }
      setStarterStored(true)
    }
    const [foods, dishes] = await Promise.all([fetchFoods(householdId), fetchDishes(householdId)])
    setLoadingStarter(false)
    if (!foods.data || !dishes.data) {
      setStarterError(STARTER_READ_FAILED)
      return
    }
    const next = { ...loaded, catalog: { foods: foods.data, dishes: dishes.data } }
    setLoaded(next)
    if (!rematch) return
    const parsed = parseDietText(text)
    if (parsed.ok) {
      const rebuilt = draftFor(parsed.file, next)
      setDraft(rebuilt)
      setBaseline(JSON.stringify(rebuilt))
    }
    else setStarterError('No hemos podido rehacer la revisión: el texto pegado ya no es válido. Tus cambios siguen aquí.')
  }

  // choose: guarda la dieta y abre «Elige tus opciones». propose: guarda también las opciones propuestas, sin pasar por ahí.
  async function handleSave(mode: 'propose' | 'choose') {
    if (!draft || !householdId) return
    const payload = toImportPayload(draft, catalog, diets.map((diet) => diet.startsOn))
    if (payload.error) {
      setError(payload.error)
      if (payload.error.field === 'problems') document.getElementById(PROBLEMS_PANEL_ID)?.focus()
      if (payload.error.field === 'newFoods') document.getElementById(NEW_FOODS_SECTION_ID)?.focus()
      if (payload.error.field === 'newUnits') document.getElementById(NEW_UNITS_SECTION_ID)?.focus()
      return
    }
    setSaving(true)
    setSavingMode(mode)
    const saved = await importDiet(householdId, payload.data)
    if (saved.error) {
      setSaving(false)
      setError(saved.error)
      return
    }
    storeText('')
    clearStoredDraft()
    // Si las opciones propuestas no se pueden guardar, la dieta ya está: se pasa a elegirlas a mano.
    const stored = mode === 'propose' && (await saveProposedChoices({ householdId, dietId: saved.data, diets, foods: catalog.foods, latestDrink }))
    setSaving(false)
    if (stored) navigate(dietPath(saved.data), { state: DIET_SAVED })
    else navigate(dietChoicesPath(saved.data), { state: FROM_IMPORT })
  }

  const replaceDish = (updated: DishDraft & { id: string }) => {
    setDraft((current) =>
      current && {
        ...current,
        newDishes: current.newDishes.map((dish) => (dish.draft.id === updated.id ? { ...dish, draft: updated, sources: {} } : dish)),
      },
    )
    setView({ kind: 'review' })
  }
  // El editor no toca el origen ni el reemplazo: se conservan los del borrador.
  const replaceFood = (updated: NewFood) => {
    setDraft((current) => {
      const existing = current?.newFoods.find((candidate) => candidate.id === updated.id)
      if (!current || !existing) return current
      return replaceNewFood(current, { ...updated, origin: existing.origin, replacement: existing.replacement }, catalog)
    })
    setView({ kind: 'review' })
  }
  const swapFood = (foodId: string, targetId: string) => {
    setDraft((current) => current && switchToOtherFood(current, foodId, targetId, catalog))
    setView({ kind: 'review' })
  }
  const swapDish = (dishId: string, targetId: string) => {
    setDraft((current) => current && switchToOtherDish(current, dishId, targetId, catalog))
    setView({ kind: 'review' })
  }
  const addNewFood = (food: NewFood) => setDraft((current) => current && { ...current, newFoods: [...current.newFoods, food] })
  const handleTextChange = (next: string) => {
    setText(next)
    storeText(next)
  }

  const backToReview = () => setView({ kind: 'review' })

  // Retoma la revisión guardada: el texto y los cambios tal como se dejaron.
  function handleResume() {
    if (!resumable) return
    setText(resumable.text)
    storeText(resumable.text)
    setError(null)
    setDraft(resumable.draft)
    setBaseline(resumable.edited ? null : JSON.stringify(resumable.draft))
    setView({ kind: 'review' })
    setResumable(null)
  }
  function handleDiscardResumable() {
    clearStoredDraft()
    setResumable(null)
  }

  if (view.kind === 'dish' && draft) {
    const dish = draft.newDishes.find((candidate) => candidate.draft.id === view.id)
    if (dish) {
      return (
        <div key={view.id} className={slideIn(stepDirection)}>
          <NewDishEditor
            key={view.id}
            dish={dish}
            foods={allFoods(draft, catalog)}
            catalogDishes={catalog.dishes}
            newDishes={draft.newDishes}
            onDone={replaceDish}
            onUseOther={(targetId) => swapDish(dish.draft.id, targetId)}
            onUndoOther={() => setDraft((current) => current && undoOtherDish(current, dish.draft.id))}
            onCreateFood={addNewFood}
            onCancel={backToReview}
          />
        </div>
      )
    }
  }
  if (view.kind === 'food' && draft) {
    const food = draft.newFoods.find((candidate) => candidate.id === view.id)
    if (food) {
      return (
        <div key={view.id} className={slideIn(stepDirection)}>
          <NewFoodEditor
            key={view.id}
            food={food}
            catalogFoods={catalog.foods}
            newFoods={draft.newFoods}
            onDone={replaceFood}
            onUseOther={(targetId) => swapFood(food.id, targetId)}
            onUndoOther={() => setDraft((current) => current && undoOtherFood(current, food.id, catalog))}
            onCancel={backToReview}
          />
        </div>
      )
    }
  }
  if (view.kind !== 'paste' && draft) {
    return (
      <div key="review" className={slideIn(stepDirection)}>
        <ReviewStep
          draft={draft}
          catalog={catalog}
          diets={diets}
          hiddenChoices={hiddenChoices}
          onChange={(next) => {
            setError(null)
            setDraft(next)
          }}
          focusId={returnId}
          foodData={foodData}
          onEditDish={(id) => {
            setReturnId(id)
            setView({ kind: 'dish', id })
          }}
          onEditFood={(id) => {
            setReturnId(id)
            setView({ kind: 'food', id })
          }}
          dirty={edited}
          onBack={() => {
            setReturnId(null)
            clearStoredDraft()
            setView({ kind: 'paste' })
          }}
          onSave={() => void handleSave('choose')}
          onSaveProposed={() => void handleSave('propose')}
          saving={saving}
          savingMode={savingMode}
          error={error}
          errorId={errorId}
          notice={
            catalog.foods.length === 0 && (
              <StarterCatalogCard
                label="Cargar y volver a emparejar"
                hint={REMATCH_HINT}
                loading={loadingStarter}
                error={starterError}
                onLoad={() => void handleLoadStarter(true)}
              />
            )
          }
        />
      </div>
    )
  }

  return (
    <div key="paste" className={slideIn(stepDirection)}>
      <PasteStep
        resume={
          <>
            {agentDraft && <AgentDraftCard createdAt={agentDraft.createdAt} onReview={handleAgentReview} onDiscard={handleAgentDiscard} />}
            {resumable && <ResumeDraftCard savedAt={resumable.savedAt} onResume={handleResume} onDiscard={handleDiscardResumable} />}
          </>
        }
        catalogNotice={
          catalog.foods.length === 0 && (
            <StarterCatalogCard
              label="Cargar alimentos y platos"
              loading={loadingStarter}
              error={starterError}
              onLoad={() => void handleLoadStarter(false)}
            />
          )
        }
        upload={<UploadCard catalog={catalog} onJsonFile={handleJsonFile} />}
        text={text}
        onTextChange={handleTextChange}
        prompt={prompt}
        status={jsonStatus}
        onReview={handleReview}
        open={pasteOpen}
        onToggle={() => setPasteOpen((current) => !current)}
      />
    </div>
  )
}
