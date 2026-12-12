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
 * Supabase does not always deliver the error code to the browser: when the
 * response header with the API version is not readable, the code arrives empty.
 * In that case the code is recovered from the provider's message, which is only
 * read here and never shown to the person.
 */
const CODE_FROM_MESSAGE: ReadonlyArray<readonly [RegExp, string]> = [
  [/user already registered/i, 'user_already_exists'],
  [/already been registered|already exists/i, 'email_exists'],
  [/email not confirmed/i, 'email_not_confirmed'],
  [/unable to validate email|invalid format|email address .* is invalid/i, 'email_address_invalid'],
  [/password should be|valid password|weak/i, 'weak_password'],
  [/rate limit|only request this after/i, 'over_request_rate_limit'],
  [/signups? (are |is )?(not allowed|disabled)/i, 'signup_disabled'],
]

function codeFromMessage(message: string): string {
  return CODE_FROM_MESSAGE.find(([pattern]) => pattern.test(message))?.[1] ?? ''
}

/**
 * Translates a Supabase Auth error into a failure kind the form can explain.
 * It reads the error code (or recovers it from the message), the status and
 * the password reasons; the provider's raw message is never shown to the person.
 */
export function describeAuthFailure(error: unknown): AuthFailure {
  const value = (typeof error === 'object' && error !== null ? error : {}) as ProviderErrorShape
  const status = typeof value.status === 'number' ? value.status : undefined
  const name = typeof value.name === 'string' ? value.name : ''
  const message = typeof value.message === 'string' ? value.message : ''
  const reasons = Array.isArray(value.reasons) ? value.reasons.filter((reason) => typeof reason === 'string') : []
  const code = typeof value.code === 'string' && value.code ? value.code : codeFromMessage(message)

  if (code === 'weak_password' || name === 'AuthWeakPasswordError' || reasons.length > 0) {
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
