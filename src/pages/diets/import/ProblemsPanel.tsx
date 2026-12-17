import { TriangleAlert } from 'lucide-react'
import { useMemo } from 'react'
import { SearchSelect } from '@/components/SearchSelect'
import { Card } from '@/components/ui/card'
import type { SearchOption } from '@/lib/optionSearch'
import { CATEGORY_LABEL, type FoodCategory } from '@/lib/catalogLabels'
import { allFoods, type Catalog, type ImportDraft } from '@/lib/dietImport'
import { resolveDish, resolveFood, type Problem } from '@/lib/dietProblems'
import { UnitProblem } from './UnitProblem'

export const PROBLEMS_PANEL_ID = 'diet-problems'
const PROBLEMS_TITLE_ID = 'diet-problems-title'

const CATEGORY_ORDER: FoodCategory[] = ['protein', 'carb', 'other']
const NO_CHOICE = ''
const CHOOSE_LABEL = 'Elige…'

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

  function renderProblem(problem: Problem) {
    if (problem.kind === 'dish') {
      return (
        <SearchSelect
          key={problem.key}
          label={`Plato «${problem.name}»`}
          value={NO_CHOICE}
          placeholder={CHOOSE_LABEL}
          options={dishes}
          onChange={(id) => onChange(resolveDish(draft, problem.name, id))}
        />
      )
    }
    if (problem.kind === 'food') {
      return (
        <SearchSelect
          key={problem.key}
          label={`Alimento «${problem.name}»`}
          value={NO_CHOICE}
          placeholder={CHOOSE_LABEL}
          options={foodOptions}
          onChange={(id) => onChange(resolveFood(draft, problem.name, id, catalog))}
        />
      )
    }
    return <UnitProblem key={problem.key} problem={problem} draft={draft} catalog={catalog} onChange={onChange} />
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
