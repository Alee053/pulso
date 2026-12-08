import { CommonModule } from '@angular/common'
import { Component, inject, OnInit, signal } from '@angular/core'
import { IconComponent } from '../../shared/icon/icon'
import { commonStrings } from '../../shared/strings/common.strings'
import { describeAuthFailure, isValidEmail } from './auth-error'
import { SupabaseAuthGateway } from './supabase-auth.gateway'
import { authStrings } from './strings/auth.strings'

type AuthMode = 'sign-in' | 'sign-up'
type AuthField = 'email' | 'password'

@Component({
  selector: 'pulso-auth-panel',
  standalone: true,
  imports: [CommonModule, IconComponent],
  templateUrl: './auth-panel.html',
  styleUrl: './auth-panel.css',
})
export class AuthPanelComponent implements OnInit {
  readonly strings = authStrings
  readonly common = commonStrings
  readonly auth = inject(SupabaseAuthGateway)
  readonly mode = signal<AuthMode>('sign-in')
  readonly passwordVisible = signal(false)
  readonly isBusy = signal(false)
  readonly message = signal<string | null>(null)
  readonly messageIsError = signal(false)
  readonly invalidField = signal<AuthField | null>(null)

  email = ''
  password = ''

  get passwordDescription(): string | null {
    const hints = []
    if (this.mode() === 'sign-up') hints.push('auth-password-hint')
    if (this.messageIsError() && this.invalidField() !== 'email') hints.push('auth-feedback')
    return hints.join(' ') || null
  }

  togglePassword(): void {
    this.passwordVisible.update((visible) => !visible)
  }

  ngOnInit(): void {
    void this.auth.initialize().catch(() => {
      this.setFeedback(this.strings.initFailed, 'error')
    })
  }

  async submit(event?: SubmitEvent): Promise<void> {
    event?.preventDefault()
    const email = this.email.trim()
    if (this.isBusy()) {
      return
    }
    if (!email || !this.password) {
      this.setFeedback(this.strings.missingCredentials, 'error', !email ? 'email' : 'password')
      return
    }
    const signingUp = this.mode() === 'sign-up'
    if (signingUp && !isValidEmail(email)) {
      this.setFeedback(this.strings.invalidEmail, 'error', 'email')
      return
    }
    if (signingUp && this.password.length < this.strings.passwordMinLength) {
      this.setFeedback(this.strings.passwordTooShort(this.strings.passwordMinLength), 'error', 'password')
      return
    }

    this.isBusy.set(true)
    this.setFeedback(null)
    try {
      const result = signingUp
        ? await this.auth.signUp(email, this.password)
        : await this.auth.signIn(email, this.password)
      this.password = ''
      this.passwordVisible.set(false)
      this.setFeedback(
        result.requiresEmailConfirmation
          ? this.strings.confirmEmail
          : signingUp
            ? this.strings.signUpSuccess
            : this.strings.signInSuccess,
      )
    } catch (error: unknown) {
      this.showFailure(error, signingUp)
    } finally {
      this.isBusy.set(false)
    }
  }

  private showFailure(error: unknown, signingUp: boolean): void {
    const failure = describeAuthFailure(error)
    switch (failure.kind) {
      case 'network':
        this.setFeedback(this.strings.networkFailed, 'error')
        return
      case 'rate-limited':
        this.setFeedback(this.strings.rateLimited, 'error')
        return
      case 'email-not-confirmed':
        this.setFeedback(this.strings.emailNotConfirmed, 'error')
        return
    }
    if (!signingUp) {
      // Sign-in keeps one neutral message so it never reveals which part was wrong.
      this.setFeedback(this.strings.signInFailed, 'error')
      return
    }
    switch (failure.kind) {
      case 'weak-password':
        this.setFeedback(
          failure.minPasswordLength && failure.minPasswordLength > this.password.length
            ? this.strings.passwordTooShort(failure.minPasswordLength)
            : this.strings.weakPassword,
          'error',
          'password',
        )
        return
      case 'invalid-email':
        this.setFeedback(this.strings.invalidEmail, 'error', 'email')
        return
      case 'account-unavailable':
        this.setFeedback(this.strings.accountUnavailable, 'error', 'email')
        return
      case 'signup-disabled':
        this.setFeedback(this.strings.signUpUnavailable, 'error')
        return
      default:
        this.setFeedback(this.strings.signUpFailed, 'error')
    }
  }

  async signOut(): Promise<void> {
    if (this.isBusy()) {
      return
    }

    this.isBusy.set(true)
    this.setFeedback(null)
    try {
      await this.auth.signOut()
      this.setFeedback(this.strings.signedOut)
    } catch {
      this.setFeedback(this.common.sessionCloseFailed, 'error')
    } finally {
      this.isBusy.set(false)
    }
  }

  private setFeedback(message: string | null, kind: 'status' | 'error' = 'status', field: AuthField | null = null): void {
    this.message.set(message)
    this.messageIsError.set(kind === 'error')
    this.invalidField.set(kind === 'error' ? field : null)
  }

  toggleMode(): void {
    this.password = ''
    this.passwordVisible.set(false)
    this.mode.update((current) => current === 'sign-in' ? 'sign-up' : 'sign-in')
    this.setFeedback(null)
  }
}
