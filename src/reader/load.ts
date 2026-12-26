import { ACTIVITY_LOAD_DAYS, fetchDailyActivity } from '@/lib/activity'
import { addDays, todayISO } from '@/lib/dates'
import { fetchDiet, fetchDiets } from '@/lib/diets'
import { fetchExtraMeals } from '@/lib/extraMealsApi'
import { fetchFoodExclusions } from '@/lib/foodExclusionsData'
import { fetchFoods } from '@/lib/foods'
import { fetchDishes } from '@/lib/dishes'
import { fetchMealConfirmations } from '@/lib/mealLogs'
import { loadRange } from '@/lib/mealRangeLoad'
import { fetchMeasurements, fetchProfiles } from '@/lib/profiles'
import { fetchProgressReviews } from '@/lib/progressReviews'
import { PHOTO_BUCKET, type Pose } from '@/lib/progressPhotos'
import { fetchPhotos } from '@/lib/progressPhotosData'
import type { ReaderPhoto, ReaderReport } from '@/lib/readerReport'
import { supabase } from '@/lib/supabase'
import { fetchTargetPeriods } from '@/lib/targetPeriods'
import { dataOf } from '../mcp/shared'
import { buildReport, periodDates, readerPeriod, recentDiets } from './report'

// A quién puede ver quien llama. `name`: el de la persona que le invitó.
export type ReaderLink = { id: string; householdId: string; userId: string; name: string; color?: 'p1' | 'p2' }

// Las fotos se ven nada más pedirlas: la dirección firmada dura lo justo para descargarlas.
const PHOTO_URL_SECONDS = 120

export async function loadReport(link: ReaderLink, now: Date, wantedDietId: string | null = null): Promise<ReaderReport> {
  const { householdId, userId } = link
  const today = todayISO(now)
  const [profiles, measurements, activity, periods, diets, photos, reviews, exclusions, foods, dishes] = await Promise.all([
    fetchProfiles(householdId),
    fetchMeasurements(householdId, userId),
    fetchDailyActivity(householdId, addDays(today, -ACTIVITY_LOAD_DAYS)),
    fetchTargetPeriods(householdId),
    fetchDiets(householdId),
    fetchPhotos(householdId, userId),
    fetchProgressReviews(householdId, userId),
    fetchFoodExclusions(householdId),
    fetchFoods(householdId),
    fetchDishes(householdId),
  ])
  const mine = dataOf(measurements)
  const allDiets = dataOf(diets)
  const timeline = recentDiets(allDiets, today)
  // Solo una de las dietas de su casa que se le enseñan; cualquier otra cosa es el periodo por defecto.
  const chosen = timeline.find((entry) => entry.diet.id === wantedDietId) ?? null
  const dates = periodDates(readerPeriod(mine, allDiets, today, chosen))
  const shown = (chosen ?? timeline.find((entry) => entry.current))?.diet
  const [range, extras, history, shownDiet] = await Promise.all([
    dates.length > 0 ? loadRange(householdId, dates, now) : null,
    dates.length > 0 ? fetchExtraMeals(householdId, dates[0], dates[dates.length - 1]) : null,
    timeline.length > 0 ? fetchMealConfirmations(householdId, timeline[0].diet.startsOn, addDays(today, -1)) : null,
    shown ? fetchDiet(shown.id) : null,
  ])
  const extraMeals = extras ? dataOf(extras) : []
  const loaded = range ? dataOf(range) : { views: [], confirmations: [] }
  return buildReport({
    userId,
    name: link.name,
    color: link.color,
    now,
    profile: dataOf(profiles).find((item) => item.userId === userId) ?? null,
    measurements: mine,
    activity: activity.data,
    periods: periods.data ?? [],
    diets: allDiets,
    chosen,
    shownDiet: shownDiet ? dataOf(shownDiet) : null,
    views: loaded.views.map(({ date, view }) => ({ date, view: { ...view, extraMeals: extraMeals.filter((extra) => extra.date === date) } })),
    confirmations: loaded.confirmations,
    history: history ? dataOf(history) : [],
    photoCount: photos.data?.length ?? 0,
    reviews: reviews.data ?? [],
    exclusions: dataOf(exclusions),
    foods: dataOf(foods),
    dishes: dataOf(dishes),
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
