import { ACTIVITY_LOAD_DAYS, fetchDailyActivity } from '@/lib/activity'
import { addDays, todayISO } from '@/lib/dates'
import { fetchDiet, fetchDiets } from '@/lib/diets'
import { fetchExtraMeals } from '@/lib/extraMealsApi'
import { fetchMealConfirmations } from '@/lib/mealLogs'
import { loadRange } from '@/lib/mealRangeLoad'
import { fetchMeasurements, fetchProfiles } from '@/lib/profiles'
import { PHOTO_BUCKET, type Pose } from '@/lib/progressPhotos'
import { fetchPhotos } from '@/lib/progressPhotosData'
import type { ReaderPhoto, ReaderReport } from '@/lib/readerReport'
import { supabase } from '@/lib/supabase'
import { fetchTargetPeriods } from '@/lib/targetPeriods'
import { dataOf } from '../mcp/shared'
import { buildReport, periodDates, readerPeriod, recentDiets } from './report'

// A quién puede ver quien llama. `name`: el de la persona que le invitó.
export type ReaderLink = { id: string; householdId: string; userId: string; name: string }

// Las fotos se ven nada más pedirlas: la dirección firmada dura lo justo para descargarlas.
const PHOTO_URL_SECONDS = 120

export async function loadReport(link: ReaderLink, now: Date): Promise<ReaderReport> {
  const { householdId, userId } = link
  const today = todayISO(now)
  const [profiles, measurements, activity, periods, diets, photos] = await Promise.all([
    fetchProfiles(householdId),
    fetchMeasurements(householdId, userId),
    fetchDailyActivity(householdId, addDays(today, -ACTIVITY_LOAD_DAYS)),
    fetchTargetPeriods(householdId),
    fetchDiets(householdId),
    fetchPhotos(householdId, userId),
  ])
  const mine = dataOf(measurements)
  const allDiets = dataOf(diets)
  const dates = periodDates(readerPeriod(mine, allDiets, today))
  const timeline = recentDiets(allDiets, today)
  const current = timeline.find((entry) => entry.current)?.diet
  const [range, extras, history, currentDiet] = await Promise.all([
    dates.length > 0 ? loadRange(householdId, dates, now) : null,
    dates.length > 0 ? fetchExtraMeals(householdId, dates[0], dates[dates.length - 1]) : null,
    timeline.length > 0 ? fetchMealConfirmations(householdId, timeline[0].diet.startsOn, addDays(today, -1)) : null,
    current ? fetchDiet(current.id) : null,
  ])
  const extraMeals = extras ? dataOf(extras) : []
  const loaded = range ? dataOf(range) : { views: [], confirmations: [] }
  return buildReport({
    userId,
    name: link.name,
    now,
    profile: dataOf(profiles).find((item) => item.userId === userId) ?? null,
    measurements: mine,
    activity: activity.data,
    periods: periods.data ?? [],
    diets: allDiets,
    currentDiet: currentDiet ? dataOf(currentDiet) : null,
    views: loaded.views.map(({ date, view }) => ({ date, view: { ...view, extraMeals: extraMeals.filter((extra) => extra.date === date) } })),
    confirmations: loaded.confirmations,
    history: history ? dataOf(history) : [],
    photoCount: photos.data?.length ?? 0,
  })
}

export async function loadPhotos(link: ReaderLink): Promise<ReaderPhoto[]> {
  const photos = dataOf(await fetchPhotos(link.householdId, link.userId))
  if (photos.length === 0) return []
  const { data, error } = await supabase.storage.from(PHOTO_BUCKET).createSignedUrls(photos.map((photo) => photo.storagePath), PHOTO_URL_SECONDS)
  if (error) throw new Error(error.message)
  const urls = new Map(data.map((item) => [item.path, item.signedUrl]))
  return photos.flatMap((photo): Array<{ day: string; pose: Pose; url: string }> => {
    const url = urls.get(photo.storagePath)
    return url ? [{ day: photo.takenOn, pose: photo.pose, url }] : []
  })
}
