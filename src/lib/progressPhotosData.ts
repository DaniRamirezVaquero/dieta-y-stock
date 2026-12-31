import { failure, success, type Result } from '@/lib/result'
import { supabase } from '@/lib/supabase'
import { PHOTO_BUCKET, photoPath, POSES, type Pose, type ProgressPhoto } from '@/lib/progressPhotos'

const PHOTO_COLUMNS = 'id, user_id, taken_on, pose, storage_path, measurement_id'
const SIGNED_URL_SECONDS = 60 * 60

type PhotoRow = { id: string; user_id: string; taken_on: string; pose: string; storage_path: string; measurement_id: string | null }

const isPose = (value: string): value is Pose => (POSES as readonly string[]).includes(value)

function toPhoto(row: PhotoRow): ProgressPhoto[] {
  if (!isPose(row.pose)) return []
  return [{ id: row.id, userId: row.user_id, takenOn: row.taken_on, pose: row.pose, storagePath: row.storage_path, measurementId: row.measurement_id }]
}

// Las fotos de la propia persona (la RLS no deja ver las de nadie más, ni siquiera al admin). De más nuevas a más antiguas.
export async function fetchPhotos(householdId: string, userId: string): Promise<Result<ProgressPhoto[]>> {
  const { data, error } = await supabase
    .from('progress_photos')
    .select(PHOTO_COLUMNS)
    .eq('household_id', householdId)
    .eq('user_id', userId)
    .order('taken_on', { ascending: false })
  if (error) return failure('No hemos podido cargar las fotos.')
  return success(data.flatMap(toPhoto))
}

// Direcciones firmadas (privadas, caducan) por ruta de Storage.
export async function signedUrls(paths: readonly string[]): Promise<Map<string, string>> {
  if (paths.length === 0) return new Map()
  const { data, error } = await supabase.storage.from(PHOTO_BUCKET).createSignedUrls([...paths], SIGNED_URL_SECONDS)
  if (error || !data) return new Map()
  return new Map(data.flatMap((item) => (item.path && item.signedUrl ? [[item.path, item.signedUrl] as const] : [])))
}

// Sube la foto ya comprimida (si ya había una de esa postura ese día, la sustituye) y guarda sus metadatos.
// Sin `measurementId`, una sustitución conserva el vínculo que tuviera.
export async function savePhoto(
  householdId: string,
  userId: string,
  day: string,
  pose: Pose,
  image: Blob,
  measurementId: string | null,
): Promise<Result<ProgressPhoto>> {
  const path = photoPath(householdId, userId, day, pose)
  const upload = await supabase.storage.from(PHOTO_BUCKET).upload(path, image, { contentType: 'image/jpeg', upsert: true })
  if (upload.error) return failure('No hemos podido subir la foto. Inténtalo de nuevo.')
  const failed = failure('No hemos podido guardar la foto. Inténtalo de nuevo.')
  // Sin upsert: ON CONFLICT DO UPDATE tocaría columnas sin permiso de UPDATE. Si ya hay metadatos, solo se revincula.
  const existing = await supabase
    .from('progress_photos')
    .select(PHOTO_COLUMNS)
    .eq('household_id', householdId)
    .eq('user_id', userId)
    .eq('taken_on', day)
    .eq('pose', pose)
  // Sin saber si es una sustitución no se borra nada del bucket: podría ser el fichero de una foto que ya existe.
  if (existing.error) return failed
  const current = existing.data[0]
  const { data, error } = !current
    ? await supabase
        .from('progress_photos')
        .insert({ household_id: householdId, user_id: userId, taken_on: day, pose, storage_path: path, measurement_id: measurementId })
        .select(PHOTO_COLUMNS)
    : measurementId === null
      ? { data: [current], error: null }
      : await supabase.from('progress_photos').update({ measurement_id: measurementId }).eq('id', current.id).select(PHOTO_COLUMNS)
  if (error || data.length === 0) {
    // Sin metadatos la foto no se ve: una nueva no se deja huérfana en el bucket.
    if (!current) await supabase.storage.from(PHOTO_BUCKET).remove([path])
    return failed
  }
  const photo = toPhoto(data[0])[0]
  return photo ? success(photo) : failed
}

export async function linkPhoto(photoId: string, measurementId: string | null): Promise<Result<string | null>> {
  const { data, error } = await supabase.from('progress_photos').update({ measurement_id: measurementId }).eq('id', photoId).select('id')
  if (error || data.length === 0) return failure('No hemos podido vincular la foto.')
  return success(measurementId)
}

// Las fotos de un día que se subieron antes de apuntar las medidas (en la revisión se puede volver atrás) se enganchan a ellas.
export async function linkDayPhotos(householdId: string, userId: string, day: string, measurementId: string): Promise<Result<string>> {
  const { error } = await supabase
    .from('progress_photos')
    .update({ measurement_id: measurementId })
    .eq('household_id', householdId)
    .eq('user_id', userId)
    .eq('taken_on', day)
    .is('measurement_id', null)
  if (error) return failure('Las medidas se han guardado, pero no hemos podido vincular las fotos. Vuelve a intentarlo.')
  return success(measurementId)
}

export async function deletePhoto(photo: Pick<ProgressPhoto, 'id' | 'storagePath'>): Promise<Result<string>> {
  const { data, error } = await supabase.from('progress_photos').delete().eq('id', photo.id).select('id')
  if (error || data.length === 0) return failure('No hemos podido borrar la foto. Inténtalo de nuevo.')
  // El fichero se borra después: si falla, no queda a la vista (sin metadatos) y solo ocupa sitio.
  await supabase.storage.from(PHOTO_BUCKET).remove([photo.storagePath])
  return success(photo.id)
}
