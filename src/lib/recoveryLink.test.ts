import { describe, expect, it } from 'vitest'
import { readRecoveryLink } from './recoveryLink'

const base = 'https://app.test'

describe('readRecoveryLink', () => {
  it.each([
    [`${base}/recuperar/nueva#access_token=a&refresh_token=b&type=recovery`, 'recovery'],
    // Sin la URL en la lista permitida, Supabase manda a la raíz.
    [`${base}/#access_token=a&refresh_token=b&type=recovery`, 'recovery'],
    [`${base}/#error=access_denied&error_code=otp_expired&error_description=x`, 'expired'],
    [`${base}/recuperar/nueva#error=server_error&error_code=unexpected_failure`, 'expired'],
    [`${base}/#access_token=a&type=signup`, null],
    [`${base}/#error=server_error&error_code=unexpected_failure`, null],
    [`${base}/plan?semana=2026-12-21`, null],
  ])('%s → %s', (href, expected) => {
    expect(readRecoveryLink(href)).toBe(expected)
  })
})
