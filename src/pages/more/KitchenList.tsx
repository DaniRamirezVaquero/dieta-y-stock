import { Apple, BookOpen, CookingPot, ListPlus } from 'lucide-react'
import { useEffect, useState } from 'react'
import { LinkRow } from '@/components/LinkRow'
import { Card } from '@/components/ui/card'
import { dietTimeline, fetchDiets } from '@/lib/diets'
import { todayISO } from '@/lib/dates'
import { supabase } from '@/lib/supabase'
import { watchWrites } from '@/lib/dataCache'
import { recall, remember } from '@/lib/screenMemory'
import { useDataVersion } from '@/lib/useDataVersion'
import { ROUTES } from '@/routes/paths'

type KitchenCounts = { dietEnd: string | null; foods: number | null; dishes: number | null; ownOptions: number | null }

async function fetchCounts(householdId: string): Promise<KitchenCounts> {
  const [diets, foods, dishes, ownOptions] = await Promise.all([
    fetchDiets(householdId),
    supabase.from('foods').select('id', { count: 'exact', head: true }).eq('household_id', householdId),
    supabase.from('dishes').select('id', { count: 'exact', head: true }).eq('household_id', householdId),
    supabase.from('own_options').select('id', { count: 'exact', head: true }).eq('household_id', householdId),
  ])
  const today = todayISO()
  const current = diets.data ? dietTimeline(diets.data, today).find((entry) => entry.status === 'current') : undefined
  const endDate = current?.endsOn
  const dietEnd = endDate ? new Intl.DateTimeFormat('es-ES', { day: 'numeric', month: 'short' }).format(new Date(`${endDate}T12:00:00`)).replace('.', '') : null
  return {
    dietEnd,
    foods: foods.error ? null : foods.count,
    dishes: dishes.error ? null : dishes.count,
    ownOptions: ownOptions.error ? null : ownOptions.count,
  }
}

export function KitchenList({ householdId }: { householdId: string }) {
  const [counts, setCounts] = useState<KitchenCounts | null>(() => recall(`kitchen|${householdId}`))
  const version = useDataVersion()
  useEffect(() => {
    let ignore = false
    const { isCurrent } = watchWrites()
    void fetchCounts(householdId).then((result) => {
      if (ignore) return
      remember(`kitchen|${householdId}`, result, isCurrent)
      setCounts(result)
    })
    return () => { ignore = true }
  }, [householdId, version])
  const dietCount = counts?.dietEnd ? `vigente hasta ${counts.dietEnd}` : undefined
  const rows = [
    { icon: BookOpen, label: 'Dietas', to: ROUTES.diets, count: dietCount },
    { icon: Apple, label: 'Alimentos', to: ROUTES.foods, count: counts?.foods ?? undefined },
    { icon: CookingPot, label: 'Platos', to: ROUTES.dishes, count: counts?.dishes ?? undefined },
    { icon: ListPlus, label: 'Opciones propias', to: ROUTES.ownOptions, count: counts?.ownOptions ?? undefined },
  ]
  return <Card className="gap-0 py-1">{rows.map((row, index) => <div key={row.label}>{index > 0 && <div className="border-t border-border" />}<LinkRow {...row} /></div>)}</Card>
}
