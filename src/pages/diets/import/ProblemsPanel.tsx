import { TriangleAlert } from 'lucide-react'
import { useMemo } from 'react'
import { SearchSelect } from '@/components/SearchSelect'
import { Card } from '@/components/ui/card'
import type { SearchOption } from '@/lib/optionSearch'
import { CATEGORY_LABEL, type FoodCategory } from '@/lib/catalogLabels'
import { allFoods, type Catalog, type ImportDraft } from '@/lib/dietImport'
import { createMissingDishes } from '@/lib/dietMissingDishes'
import { createMissingFoods, resolveDish, resolveFood, type Problem } from '@/lib/dietProblems'
import { problemContext } from '@/lib/dietProblemContext'
import { similarFoods } from '@/lib/foodNames'
import { Button } from '@/components/ui/button'
import { UnitProblem } from './UnitProblem'

export const PROBLEMS_PANEL_ID = 'diet-problems'
const PROBLEMS_TITLE_ID = 'diet-problems-title'

const CATEGORY_ORDER: FoodCategory[] = ['protein', 'carb', 'other']
const NO_CHOICE = ''
const CHOOSE_LABEL = 'Elige…'
const CREATE = '__create__'

type ProblemsPanelProps = {
  problems: Problem[]
  draft: ImportDraft
  catalog: Catalog
  onChange: (draft: ImportDraft) => void
  // Falso cuando otro aviso (la tarjeta del catálogo vacío) ya lo dice todo: solo quedan el título y los selects.
  showNotice?: boolean
}

export function ProblemsPanel({ problems, draft, catalog, onChange, showNotice = true }: ProblemsPanelProps) {
  const dishes = useMemo<SearchOption<string>[]>(
    () => [
      ...catalog.dishes.map((dish) => ({ value: dish.id, label: dish.name })),
      ...draft.newDishes.map((dish) => ({ value: dish.draft.id, label: dish.draft.name })),
    ],
    [catalog.dishes, draft.newDishes],
  )
  const foodOptions = useMemo<SearchOption<string>[]>(
    () =>
      CATEGORY_ORDER.flatMap((category) =>
        allFoods(draft, catalog)
          .filter((food) => food.category === category)
          .map((food) => ({ value: food.id, label: food.name, group: CATEGORY_LABEL[category] })),
      ),
    [draft, catalog],
  )

  // Lo más parecido que ya hay (biblioteca o de esta misma dieta), para resolverlo con un toque.
  const similarTo = (problem: Extract<Problem, { kind: 'dish' | 'food' }>) =>
    problem.kind === 'dish'
      ? similarFoods(problem.name, dishes.map((dish) => ({ id: dish.value, name: dish.label })), 1)[0]
      : similarFoods(problem.name, allFoods(draft, catalog), 1)[0]

  const createOption = (name: string): SearchOption<string> => ({ value: CREATE, label: `Crear «${name}» nuevo`, pinned: true, icon: 'plus' })

  function renderChoice(problem: Extract<Problem, { kind: 'dish' | 'food' }>) {
    const isDish = problem.kind === 'dish'
    const similar = similarTo(problem)
    const use = (id: string) => onChange(isDish ? resolveDish(draft, problem.name, id) : resolveFood(draft, problem.name, id, catalog))
    return (
      <>
        <div className="flex flex-col gap-2 rounded-inner bg-secondary p-3">
          <p className="text-body">
            {similar ? (
              <>
                Se parece a <strong>{similar.name}</strong>, de tu {isDish ? 'biblioteca' : 'catálogo'}.
              </>
            ) : (
              `No se parece a nada de tu ${isDish ? 'biblioteca' : 'catálogo'}.`
            )}
          </p>
          {similar && (
            <Button type="button" variant="tinted" className="h-auto min-h-11 w-full whitespace-normal py-2" onClick={() => use(similar.id)}>
              Usar «{similar.name}»
            </Button>
          )}
        </div>
        <SearchSelect
          label={isDish ? `Plato «${problem.name}»` : `Alimento «${problem.name}»`}
          value={NO_CHOICE}
          placeholder={CHOOSE_LABEL}
          options={[createOption(problem.name), ...(isDish ? dishes : foodOptions)]}
          onChange={(id) => {
            if (id !== CREATE) return use(id)
            onChange(isDish ? createMissingDishes(draft, catalog, undefined, problem.name) : createMissingFoods(draft, catalog, undefined, problem.name))
          }}
        />
      </>
    )
  }

  function renderProblem(problem: Problem) {
    const where = problemContext(draft, problem)
    return (
      <div key={problem.key} className="flex flex-col gap-2 border-t border-border pt-3 first:border-t-0 first:pt-0">
        {problem.kind !== 'unit' && <p className="text-section break-words">«{problem.name}»</p>}
        {where && <p className="text-label font-normal break-words text-muted-foreground">{where}</p>}
        {problem.kind === 'unit' ? (
          <UnitProblem problem={problem} draft={draft} catalog={catalog} onChange={onChange} />
        ) : (
          renderChoice(problem)
        )}
      </div>
    )
  }

  const noun = problems.length === 1 ? 'nombre que no encontramos' : 'nombres que no encontramos'
  return (
    <Card
      id={PROBLEMS_PANEL_ID}
      role="region"
      aria-labelledby={PROBLEMS_TITLE_ID}
      tabIndex={-1}
      className="outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      <h2 id={PROBLEMS_TITLE_ID} className="text-section">
        Para resolver ({problems.length})
      </h2>
      {showNotice && (
        <p role="status" className="flex items-start gap-2 rounded-inner bg-warning-soft p-3 text-body text-warning-foreground">
          <TriangleAlert className="mt-0.5 size-5 shrink-0" strokeWidth={1.9} aria-hidden />
          <span>
            <strong>
              Hay {problems.length} {noun}.
            </strong>{' '}
            Elige a qué corresponde cada uno.
          </span>
        </p>
      )}
      {problems.map(renderProblem)}
    </Card>
  )
}
