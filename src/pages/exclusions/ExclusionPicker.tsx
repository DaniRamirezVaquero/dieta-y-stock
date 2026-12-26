import { SearchSelect } from '@/components/SearchSelect'
import { ExclusionOptionsSkeleton } from '@/components/screenSkeletons'
import { exclusionUse } from '@/lib/foodExclusionsView'
import type { SearchOption } from '@/lib/optionSearch'
import type { ExclusionDataState } from './useExclusionData'

const IN_DIET = 'En tu dieta'
const OTHERS = 'Otros alimentos'
const ROLE_TEXT = { main_protein: ' · es la proteína', main_carb: ' · es el hidrato' } as const

// Lo de la dieta primero, con en cuántos platos sale; lo ya marcado no aparece.
export function pickerOptions(data: Extract<ExclusionDataState, { status: 'ready' }>, userId: string): SearchOption<string>[] {
  const marked = new Set(data.exclusions.filter((item) => item.userId === userId).map((item) => item.foodId))
  return [...data.view.catalog.foods.values()]
    .filter((food) => !food.household && !marked.has(food.id))
    .sort((a, b) => a.name.localeCompare(b.name, 'es'))
    .map((food): SearchOption<string> => {
      const use = exclusionUse(data.diets, data.view.catalog, food.id)
      const where = `En ${use.dishCount} ${use.dishCount === 1 ? 'plato' : 'platos'}${use.role ? ROLE_TEXT[use.role] : ''}`
      return { value: food.id, label: food.name, group: use.dishCount > 0 ? IN_DIET : OTHERS, detail: use.dishCount > 0 ? where : 'No sale en esta dieta' }
    })
    .sort((a, b) => Number(a.group === OTHERS) - Number(b.group === OTHERS))
}

type Props = {
  title: string
  userId: string
  data: ExclusionDataState
  open: boolean
  onOpenChange: (open: boolean) => void
  onPick: (foodId: string) => void
}

export function ExclusionPicker({ title, userId, data, open, onOpenChange, onPick }: Props) {
  return (
    <SearchSelect
      label={title}
      searchLabel="Buscar alimento"
      placeholder=""
      options={data.status === 'ready' && open ? pickerOptions(data, userId) : []}
      value=""
      onChange={onPick}
      emptyText={data.status === 'failed' ? 'No hemos podido cargar los alimentos. Cierra y vuelve a intentarlo.' : data.status === 'ready' ? 'No queda nada que marcar.' : ''}
      extra={data.status === 'loading' ? () => <ExclusionOptionsSkeleton /> : undefined}
      fixedHeight
      sheet={{ open, onOpenChange }}
    />
  )
}
