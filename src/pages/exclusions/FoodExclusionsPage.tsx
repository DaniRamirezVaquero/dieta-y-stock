import { ChevronRight, Plus } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Navigate, useParams } from 'react-router'
import { useAuth } from '@/auth/useAuth'
import { BackLink } from '@/components/BackLink'
import { FloatingNotice } from '@/components/FloatingNotice'
import { PageHeader } from '@/components/PageHeader'
import { FoodExclusionsSkeleton } from '@/components/screenSkeletons'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import type { FoodExclusion } from '@/lib/foodExclusions'
import { fetchFoodExclusions, saveFoodExclusion } from '@/lib/foodExclusionsData'
import { lowerFirst } from '@/lib/foodExclusionsView'
import { fetchFoods, type Food } from '@/lib/foods'
import { fetchMembers, type Member } from '@/lib/household'
import { PlanLoadError } from '@/pages/plan/PlanLoadError'
import { profilePath, ROUTES } from '@/routes/paths'
import { ExclusionFlow } from './ExclusionFlow'
import type { ExclusionChange } from './ExclusionSheet'
import { exclusionCountText } from './exclusionCount'

type Loaded = { key: string; data: { members: Member[]; foods: Food[]; exclusions: FoodExclusion[] } | null }

export function FoodExclusionsPage() {
  const auth = useAuth()
  const { userId = '' } = useParams()
  const householdId = auth.status === 'signedIn' ? auth.membership?.householdId : undefined
  const [attempt, setAttempt] = useState(0)
  const [version, setVersion] = useState(0)
  const [loaded, setLoaded] = useState<Loaded | null>(null)
  const [target, setTarget] = useState<string | null | undefined>(undefined)
  const [notice, setNotice] = useState<{ text: string; undo?: FoodExclusion } | null>(null)
  const key = `${householdId}|${userId}|${attempt}`

  useEffect(() => {
    if (!householdId) return
    let ignore = false
    Promise.all([fetchMembers(householdId), fetchFoods(householdId), fetchFoodExclusions(householdId)]).then(([members, foods, exclusions]) => {
      if (ignore) return
      const data = members.data && foods.data && exclusions.data ? { members: members.data, foods: foods.data, exclusions: exclusions.data } : null
      setLoaded({ key, data })
    })
    return () => {
      ignore = true
    }
  }, [householdId, userId, key, version])

  if (auth.status !== 'signedIn' || !auth.membership || !householdId) return null
  const me = auth.session.user.id
  // La misma regla que private.can_edit_person en la base de datos.
  const canEdit = auth.membership.role === 'admin' || userId === me
  const mine = userId === me
  const current = loaded?.key === key ? loaded : null
  const data = current?.data
  const member = data?.members.find((item) => item.userId === userId)
  if (data && !member) return <Navigate to={ROUTES.more} replace />

  const names = new Map(data?.foods.map((food) => [food.id, food.name]))
  const list = (data?.exclusions.filter((item) => item.userId === userId) ?? [])
    .map((item) => ({ ...item, name: names.get(item.foodId) ?? 'Alimento' }))
    .sort((a, b) => a.name.localeCompare(b.name, 'es'))
  const title = mine ? 'Lo que no como' : 'Lo que no come'

  function saved({ foodId, previous, next }: ExclusionChange) {
    setVersion((value) => value + 1)
    const food = lowerFirst(names.get(foodId) ?? 'el alimento')
    if (next === null && previous) setNotice({ text: `${mine ? 'Vuelves a comer' : `${member?.displayName} vuelve a comer`} ${food}.`, undo: previous })
    else setNotice({ text: 'Guardado.' })
  }

  async function undo(exclusion: FoodExclusion) {
    setNotice(null)
    const result = await saveFoodExclusion(householdId as string, exclusion)
    if (result.error) setNotice({ text: result.error.message })
    else setVersion((value) => value + 1)
  }

  const add = (label: string, variant?: 'outline') => (
    <Button type="button" variant={variant} className="shrink-0" onClick={() => setTarget(null)}>
      <Plus strokeWidth={1.9} aria-hidden />
      {label}
    </Button>
  )

  return (
    <>
      <BackLink to={profilePath(userId)} label="Perfil" />
      <PageHeader
        title={title}
        subtitle={data ? <span className="tabular-nums">{exclusionCountText(list.length)}</span> : undefined}
        action={canEdit && list.length > 0 ? add('Añadir', 'outline') : undefined}
      />
      {!current && <FoodExclusionsSkeleton />}
      {current && !data && (
        <PlanLoadError message="No hemos podido cargar la lista. Vuelve a intentarlo en un momento." onRetry={() => setAttempt((value) => value + 1)} />
      )}
      {data && list.length === 0 && (
        <Card>
          <p className="text-body text-muted-foreground">
            {mine
              ? '¿Hay algo de la dieta que nunca te comes? Márcalo una vez y dejará de salir en tu plato y en tu parte de la compra.'
              : `Lo que ${member?.displayName} nunca come deja de salir en su plato y en su parte de la compra.`}
          </p>
          {canEdit && add('Añadir alimento')}
        </Card>
      )}
      {list.length > 0 && (
        <>
          <Card>
            <ul className="flex flex-col divide-y divide-border">
              {list.map((item) => {
                const content = (
                  <>
                    <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                      <span className="text-body font-[650] break-words">{item.name}</span>
                      <span className="text-label font-normal break-words text-muted-foreground">
                        {item.substituteFoodId ? `En su lugar, ${lowerFirst(names.get(item.substituteFoodId) ?? 'otro alimento')}` : 'Sin nada en su lugar'}
                      </span>
                    </span>
                    {canEdit && <ChevronRight className="size-5 shrink-0 text-muted-foreground" strokeWidth={1.9} aria-hidden />}
                  </>
                )
                return (
                  <li key={item.foodId}>
                    {canEdit ? (
                      <button
                        type="button"
                        onClick={() => setTarget(item.foodId)}
                        className="flex min-h-15 w-full items-center gap-2.5 rounded-inner py-2 text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-solid focus-visible:outline-ring"
                      >
                        {content}
                      </button>
                    ) : (
                      <div className="flex min-h-15 items-center gap-2.5 py-2">{content}</div>
                    )}
                  </li>
                )
              })}
            </ul>
          </Card>
          <p className="px-1 pt-2.5 text-label font-normal text-muted-foreground">
            {canEdit && (mine ? 'Toca uno para cambiarlo o para volver a comerlo. ' : 'Toca uno para cambiarlo o quitarlo. ')}
            {mine ? 'Solo cambia tu plato; los de los demás siguen igual.' : 'Solo cambia su plato; los de los demás siguen igual.'}
          </p>
        </>
      )}
      <FloatingNotice
        message={notice?.text ?? null}
        onDismiss={() => setNotice(null)}
        onUndo={notice?.undo ? () => void undo(notice.undo as FoodExclusion) : undefined}
      />
      <ExclusionFlow
        householdId={householdId}
        userId={userId}
        name={member?.displayName ?? ''}
        mine={mine}
        target={target}
        onClose={() => setTarget(undefined)}
        onSaved={saved}
      />
    </>
  )
}
