import { ArrowRight, Check, TriangleAlert } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import { DietSavedSkeleton } from '@/components/screenSkeletons'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { formatDayInline, formatDayRecent, mondayOf, todayISO } from '@/lib/dates'
import type { DietSummary } from '@/lib/diets'
import { canSeeProgress, fetchMembers, type Member } from '@/lib/household'
import { fetchMeasurements, fetchProfiles } from '@/lib/profiles'
import { listRange } from '@/lib/shoppingRange'
import { targetFor } from '@/lib/targets'
import { dietChoicesPath, profilePath, progressPath, shoppingPath } from '@/routes/paths'

type Unmeasured = Member & { status: 'missingProfile' | 'missingMeasurement' }

// Quién de la casa se queda sin cantidades en la compra. Si algo no se puede leer, no se dice de nadie.
async function fetchUnmeasured(householdId: string): Promise<Unmeasured[]> {
  const [members, profiles, measurements] = await Promise.all([
    fetchMembers(householdId),
    fetchProfiles(householdId),
    fetchMeasurements(householdId),
  ])
  if (!members.data || !profiles.data || !measurements.data) return []
  return members.data.flatMap((member) => {
    const { status } = targetFor(
      profiles.data.find((profile) => profile.userId === member.userId) ?? null,
      measurements.data.filter((measurement) => measurement.userId === member.userId),
      new Date(),
    )
    return status === 'ready' ? [] : [{ ...member, status }]
  })
}

const joinNames = (names: string[]) =>
  names.length < 2 ? (names[0] ?? '') : `${names.slice(0, -1).join(', ')} y ${names[names.length - 1]}`

// «del 4 al 17 ene», con los dos meses si cambian y con los años si cruza de año.
function daysText(from: string, to: string): string {
  const start = from.slice(0, 7) === to.slice(0, 7) ? String(Number(from.slice(8))) : formatDayRecent(from, to)
  return `del ${start} al ${formatDayRecent(to, from)}`
}

function summary(diet: DietSummary, diets: DietSummary[], today: string, missing: string) {
  const less = missing ? `, menos lo de ${missing}` : ''
  if (diet.startsOn <= today) return less ? `La compra está calculada${less}.` : 'La compra ya está calculada.'
  // La compra no se guarda: se calcula al abrirla, con los mismos días que la lista.
  const range = listRange(diets, mondayOf(diet.startsOn), today, 'diet')
  const days = daysText(range.dates[0], range.end)
  const calculated = less ? 'está calculada' : 'ya está calculada'
  return `Empieza el ${formatDayInline(diet.startsOn)}. La compra ${days} ${calculated} con lo que hay hoy en casa${less}, y se irá ajustando.`
}

const CIRCLE = 'flex size-9 shrink-0 items-center justify-center rounded-full'

type Props = {
  householdId: string
  userId?: string
  diet: DietSummary
  // null mientras se leen.
  diets: DietSummary[] | null
}

// «Dieta guardada»: el final de la importación, con el camino a la compra.
export function DietSavedCard({ householdId, userId, diet, diets }: Props) {
  const [unmeasured, setUnmeasured] = useState<Unmeasured[] | null>(null)

  useEffect(() => {
    let ignore = false
    void fetchUnmeasured(householdId).then((found) => {
      if (!ignore) setUnmeasured(found)
    })
    return () => {
      ignore = true
    }
  }, [householdId])

  if (!unmeasured || !diets) return <DietSavedSkeleton />

  const today = todayISO()
  const names = joinNames(unmeasured.map((member) => member.displayName))
  // Las medidas de quien mira primero; después, las de quien falte.
  // A quien no comparte su progreso solo le puede apuntar medidas esa persona.
  const reachable = unmeasured.filter((member) => member.status === 'missingProfile' || canSeeProgress(member, userId ?? null))
  const target = reachable.find((member) => member.userId === userId) ?? reachable[0]
  const canMeasure = unmeasured.length === 0 || target !== undefined
  const measuresPath = target?.status === 'missingProfile' ? profilePath(target.userId) : progressPath(target?.userId ?? userId)
  const week = mondayOf(diet.startsOn > today ? diet.startsOn : today)

  return (
    <Card>
      <div role="status" className="flex items-start gap-2.5">
        <span className={`${CIRCLE} bg-secondary text-primary`}>
          <Check className="size-5" strokeWidth={2.4} aria-hidden />
        </span>
        <p className="flex min-w-0 flex-col gap-0.5 break-words">
          <strong className="text-section">Dieta guardada</strong>
          <span className="text-body tabular-nums text-muted-foreground">
            {summary(diet, diets.length > 0 ? diets : [diet], today, names)}
          </span>
        </p>
      </div>
      {names && (
        <div className="flex items-start gap-2.5 border-t border-border pt-3">
          <span className={`${CIRCLE} bg-warning-soft text-warning`}>
            <TriangleAlert className="size-5" strokeWidth={1.9} aria-hidden />
          </span>
          <p className="flex min-w-0 flex-col break-words">
            <span className="text-body font-[650]">
              {names} {unmeasured.length === 1 ? 'no tiene' : 'no tienen'} medidas
            </span>
            <span className="text-label font-normal text-muted-foreground">
              Sus raciones principales no están en la compra hasta que {canMeasure ? 'las apuntéis' : 'las apunte'}.
            </span>
          </p>
        </div>
      )}
      <div className="flex flex-col gap-2">
        <Button asChild className="min-h-11 w-full">
          <Link to={shoppingPath(week, 'diet')}>
            Ver la compra
            <ArrowRight aria-hidden />
          </Link>
        </Button>
        <div className={canMeasure ? 'grid grid-cols-2 gap-2' : 'grid gap-2'}>
          {canMeasure && (
            <Button asChild variant="outline" className="min-h-11 px-2">
              <Link to={measuresPath}>Apuntar medidas</Link>
            </Button>
          )}
          <Button asChild variant="outline" className="min-h-11 px-2">
            <Link to={dietChoicesPath(diet.id)}>Elegir opciones</Link>
          </Button>
        </div>
      </div>
    </Card>
  )
}
