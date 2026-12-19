import { beforeEach, describe, expect, it } from 'vitest'
import { forgetJob, readStoredJob, storeJob, type StoredJob } from '@/lib/dietImportJobStore'

const job: StoredJob = { householdId: 'h1', jobId: 'j1', text: 'Lunes: pollo', fileName: 'dieta.pdf', startedAt: 1_000_000 }

describe('dietImportJobStore', () => {
  beforeEach(() => localStorage.clear())

  it('guarda y recupera el trabajo', () => {
    storeJob(job)
    expect(readStoredJob(job.startedAt + 1000)).toEqual(job)
  })

  it('sin nada guardado, null', () => expect(readStoredJob()).toBeNull())

  it('pasada una hora ya no hay nada a lo que reengancharse', () => {
    storeJob(job)
    expect(readStoredJob(job.startedAt + 61 * 60_000)).toBeNull()
    expect(readStoredJob(job.startedAt + 59 * 60_000)).not.toBeNull()
  })

  it('descarta lo que no tiene la forma de un trabajo', () => {
    localStorage.setItem('diet-import-job', 'no json')
    expect(readStoredJob()).toBeNull()
    localStorage.setItem('diet-import-job', JSON.stringify({ ...job, jobId: 3 }))
    expect(readStoredJob(job.startedAt)).toBeNull()
  })

  it('forgetJob lo borra', () => {
    storeJob(job)
    forgetJob()
    expect(readStoredJob(job.startedAt)).toBeNull()
  })
})
