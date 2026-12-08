export type AuthFailureKind =
  | 'weak-password'
  | 'invalid-email'
  | 'account-unavailable'
  | 'email-not-confirmed'
  | 'rate-limited'
  | 'signup-disabled'
  | 'network'
  | 'unknown'

export interface AuthFailure {
  kind: AuthFailureKind
  /** Minimum password length reported by the provider, when it states one. */
  minPasswordLength?: number
}

interface ProviderErrorShape {
  code?: unknown
  status?: unknown
  name?: unknown
  message?: unknown
  reasons?: unknown
}

/**
 * Translates a Supabase Auth error into a failure kind the form can explain.
 * It reads only the error code, status and password reasons; the provider's
 * raw message is never shown to the person.
 */
export function describeAuthFailure(error: unknown): AuthFailure {
  const value = (typeof error === 'object' && error !== null ? error : {}) as ProviderErrorShape
  const code = typeof value.code === 'string' ? value.code : ''
  const status = typeof value.status === 'number' ? value.status : undefined
  const name = typeof value.name === 'string' ? value.name : ''
  const message = typeof value.message === 'string' ? value.message : ''

  if (code === 'weak_password' || name === 'AuthWeakPasswordError') {
    const match = /at least (\d+) characters/i.exec(message)
    return match ? { kind: 'weak-password', minPasswordLength: Number(match[1]) } : { kind: 'weak-password' }
  }
  if (code === 'email_address_invalid' || (code === 'validation_failed' && /email/i.test(message))) {
    return { kind: 'invalid-email' }
  }
  if (code === 'validation_failed' && /password/i.test(message)) {
    return { kind: 'weak-password' }
  }
  if (code === 'user_already_exists' || code === 'email_exists' || code === 'identity_already_exists') {
    return { kind: 'account-unavailable' }
  }
  if (code === 'email_not_confirmed') {
    return { kind: 'email-not-confirmed' }
  }
  if (code === 'over_email_send_rate_limit' || code === 'over_request_rate_limit' || status === 429) {
    return { kind: 'rate-limited' }
  }
  if (code === 'signup_disabled' || code === 'email_provider_disabled' || code === 'email_address_not_authorized') {
    return { kind: 'signup-disabled' }
  }
  if (name === 'AuthRetryableFetchError' || status === 0 || error instanceof TypeError) {
    return { kind: 'network' }
  }
  return { kind: 'unknown' }
}

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/

export function isValidEmail(email: string): boolean {
  return EMAIL_PATTERN.test(email)
}
