import { ChevronRight } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useAuth } from '@/auth/useAuth'
import { PersonDot } from '@/components/PersonDot'
import type { FoodExclusion } from '@/lib/foodExclusions'
import { fetchFoodExclusions } from '@/lib/foodExclusionsData'
import { lowerFirst } from '@/lib/foodExclusionsView'
import { fetchFoods } from '@/lib/foods'
import { fetchMembers, type Member } from '@/lib/household'
import { FoldGroup } from '@/pages/catalog/FoldGroup'
import { ExclusionFlow } from './ExclusionFlow'

type Data = { members: Member[]; names: Map<string, string>; exclusions: FoodExclusion[] }

function summary(data: Data, foodId: string): string {
  const parts = data.members.flatMap((member) => {
    const item = data.exclusions.find((entry) => entry.userId === member.userId && entry.foodId === foodId)
    if (!item) return []
    const substitute = item.substituteFoodId ? data.names.get(item.substituteFoodId) : undefined
    return [`${member.displayName}${substitute ? ` · ${lowerFirst(substitute)} en su lugar` : ' no lo come'}`]
  })
  return parts.length > 0 ? parts.join(', ') : 'Lo come toda la casa'
}

// Atajo en la ficha del alimento (issue 244): quién de la casa no lo come.
export function FoodEaters({ householdId, foodId }: { householdId: string; foodId: string }) {
  const auth = useAuth()
  const [open, setOpen] = useState(false)
  const [version, setVersion] = useState(0)
  const [data, setData] = useState<Data | null>(null)
  const [userId, setUserId] = useState<string | null>(null)

  useEffect(() => {
    let ignore = false
    Promise.all([fetchMembers(householdId), fetchFoods(householdId), fetchFoodExclusions(householdId)])
      .then(([members, foods, exclusions]) => {
        if (ignore || !members.data || !foods.data || !exclusions.data) return
        setData({ members: members.data, names: new Map(foods.data.map((food) => [food.id, food.name])), exclusions: exclusions.data })
      })
      // Es un atajo: si no carga, no sale (la lista está en el perfil).
      .catch(() => {})
    return () => {
      ignore = true
    }
  }, [householdId, version])

  if (auth.status !== 'signedIn' || !data) return null
  const me = auth.session.user.id
  const admin = auth.membership?.role === 'admin'
  const member = data.members.find((item) => item.userId === userId)

  return (
    <>
      <FoldGroup title="Quién no lo come" summary={summary(data, foodId)} open={open} onToggle={() => setOpen((current) => !current)}>
        <ul className="flex flex-col divide-y divide-border">
          {data.members.map((item) => {
            const exclusion = data.exclusions.find((entry) => entry.userId === item.userId && entry.foodId === foodId)
            const substitute = exclusion?.substituteFoodId ? data.names.get(exclusion.substituteFoodId) : undefined
            const canEdit = admin || item.userId === me
            const content = (
              <>
                <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <PersonDot name={item.displayName} person={item.color === 'p2' ? 2 : 1} />
                  {substitute && <span className="text-label font-normal break-words text-muted-foreground">En su lugar, {lowerFirst(substitute)}</span>}
                </span>
                <span className="shrink-0 text-label font-normal text-muted-foreground">{exclusion ? 'No lo come' : 'Lo come'}</span>
                {canEdit && <ChevronRight className="size-5 shrink-0 text-muted-foreground" strokeWidth={1.9} aria-hidden />}
              </>
            )
            return (
              <li key={item.userId}>
                {canEdit ? (
                  <button
                    type="button"
                    onClick={() => setUserId(item.userId)}
                    className="flex min-h-14 w-full items-center gap-2.5 rounded-inner py-2 text-left focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-ring"
                  >
                    {content}
                  </button>
                ) : (
                  <div className="flex min-h-14 items-center gap-2.5 py-2">{content}</div>
                )}
              </li>
            )
          })}
        </ul>
      </FoldGroup>
      <ExclusionFlow
        householdId={householdId}
        userId={userId ?? ''}
        name={member?.displayName ?? ''}
        mine={userId === me}
        target={userId ? foodId : undefined}
        onClose={() => setUserId(null)}
        onSaved={() => setVersion((current) => current + 1)}
      />
    </>
  )
}
