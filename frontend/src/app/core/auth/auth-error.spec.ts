import { AuthApiError, AuthRetryableFetchError, AuthWeakPasswordError } from '@supabase/supabase-js'
import { describe, expect, it } from 'vitest'
import { describeAuthFailure, isValidEmail } from './auth-error'

describe('describeAuthFailure', () => {
  it('reads the minimum length from a weak password error', () => {
    const error = new AuthWeakPasswordError('Password should be at least 8 characters.', 422, ['length'])

    expect(describeAuthFailure(error)).toEqual({ kind: 'weak-password', minPasswordLength: 8 })
  })

  it('keeps weak password errors without a length rule generic', () => {
    const error = new AuthWeakPasswordError('Password is known to be weak and easy to guess.', 422, ['pwned'])

    expect(describeAuthFailure(error)).toEqual({ kind: 'weak-password' })
  })

  it('maps provider codes to the failures the form explains', () => {
    expect(describeAuthFailure(new AuthApiError('Unable to validate email address: invalid format', 400, 'validation_failed')).kind)
      .toBe('invalid-email')
    expect(describeAuthFailure(new AuthApiError('User already registered', 422, 'user_already_exists')).kind)
      .toBe('account-unavailable')
    expect(describeAuthFailure(new AuthApiError('Email rate limit exceeded', 429, 'over_email_send_rate_limit')).kind)
      .toBe('rate-limited')
    expect(describeAuthFailure(new AuthApiError('Email not confirmed', 400, 'email_not_confirmed')).kind)
      .toBe('email-not-confirmed')
    expect(describeAuthFailure(new AuthApiError('Signups not allowed for this instance', 422, 'signup_disabled')).kind)
      .toBe('signup-disabled')
    expect(describeAuthFailure(new AuthRetryableFetchError('Failed to fetch', 0)).kind).toBe('network')
  })

  it('recovers the failure from the message when the browser receives no error code', () => {
    // Supabase sends the code in a format the client only reads when it can see the
    // API version header; in the browser that header may be hidden and the code is empty.
    expect(describeAuthFailure(new AuthApiError('User already registered', 422, undefined)).kind)
      .toBe('account-unavailable')
    expect(describeAuthFailure(new AuthApiError('Email not confirmed', 400, undefined)).kind)
      .toBe('email-not-confirmed')
    expect(describeAuthFailure(new AuthApiError('Unable to validate email address: invalid format', 400, undefined)).kind)
      .toBe('invalid-email')
    expect(describeAuthFailure(new AuthApiError('Signups not allowed for this instance', 422, undefined)).kind)
      .toBe('signup-disabled')
    expect(describeAuthFailure(new AuthApiError('Invalid login credentials', 400, undefined)).kind)
      .toBe('unknown')
  })

  it('treats password reasons as a weak password even without a code', () => {
    expect(describeAuthFailure({ message: 'Password is too weak', status: 422, reasons: ['characters'] }))
      .toEqual({ kind: 'weak-password' })
  })

  it('falls back to an unknown failure for unexpected provider errors', () => {
    expect(describeAuthFailure(new AuthApiError('Database error saving new user', 500, 'unexpected_failure')).kind)
      .toBe('unknown')
    expect(describeAuthFailure('boom').kind).toBe('unknown')
  })
})

describe('isValidEmail', () => {
  it('accepts a normal address and rejects incomplete ones', () => {
    expect(isValidEmail('persona@correo.com')).toBe(true)
    expect(isValidEmail('persona@correo')).toBe(false)
    expect(isValidEmail('persona.correo.com')).toBe(false)
    expect(isValidEmail('per sona@correo.com')).toBe(false)
  })
})
