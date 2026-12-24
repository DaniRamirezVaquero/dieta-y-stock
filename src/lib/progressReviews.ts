import { EMPTY_ANSWERS, NOTE_MAX, type Level, type ProgressReview, type ReviewAnswers } from '@/lib/progressFeelings'
import { failure, success, type Result } from '@/lib/result'
import { supabase } from '@/lib/supabase'

// Fase 99: cómo se ha encontrado la persona en cada revisión «Cómo ha ido». La RLS solo deja ver y escribir la propia.
const toLevel = (value: number | null): Level | null => (value === 1 || value === 2 || value === 3 ? value : null)

const LOAD_FAILED = 'No hemos podido cargar tus revisiones.'
const SAVE_FAILED = 'No hemos podido guardar. Vuelve a intentarlo.'

// De la más reciente a la más antigua.
export async function fetchProgressReviews(householdId: string, userId: string): Promise<Result<ProgressReview[]>> {
  const { data, error } = await supabase
    .from('progress_reviews')
    .select('reviewed_on, hunger, energy, digestion, note')
    .eq('household_id', householdId)
    .eq('user_id', userId)
    .order('reviewed_on', { ascending: false })
    .limit(30)
  if (error) return failure(LOAD_FAILED)
  return success(
    data.map((row) => ({ reviewedOn: row.reviewed_on, hunger: toLevel(row.hunger), energy: toLevel(row.energy), digestion: toLevel(row.digestion), note: row.note })),
  )
}

async function write(householdId: string, userId: string, day: string, answers: ReviewAnswers, keep: boolean): Promise<Result<null>> {
  const { error } = await supabase.from('progress_reviews').upsert(
    { household_id: householdId, user_id: userId, reviewed_on: day, ...answers },
    { onConflict: 'household_id,user_id,reviewed_on', ignoreDuplicates: keep },
  )
  return error ? failure(SAVE_FAILED) : success(null)
}

export const saveProgressReview = (householdId: string, userId: string, day: string, answers: ReviewAnswers) =>
  write(householdId, userId, day, { ...answers, note: answers.note?.trim().slice(0, NOTE_MAX) || null }, false)

// «Terminar sin contestar»: deja constancia de la revisión sin pisar lo que se hubiera contestado ese día.
export const skipProgressReview = (householdId: string, userId: string, day: string) => write(householdId, userId, day, EMPTY_ANSWERS, true)
