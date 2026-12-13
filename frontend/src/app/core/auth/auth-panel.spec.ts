import { signal } from '@angular/core'
import { TestBed } from '@angular/core/testing'
import { AuthApiError, AuthWeakPasswordError } from '@supabase/supabase-js'
import { describe, expect, it, vi } from 'vitest'
import { AuthPanelComponent } from './auth-panel'
import { SupabaseAuthGateway } from './supabase-auth.gateway'
import type { AuthenticatedUser } from './supabase-auth.gateway'

describe('AuthPanelComponent', () => {
  it('explains when local Auth is not configured', () => {
    const auth = createGatewayStub(false)
    const fixture = createFixture(auth)

    expect(fixture.nativeElement.textContent).toContain(
      'El acceso no está disponible en este momento.',
    )
    expect(auth.initialize).toHaveBeenCalledOnce()
  })

  it('can reveal a password and starts registration with a masked, empty password', () => {
    const fixture = createFixture(createGatewayStub(true))
    const root = fixture.nativeElement as HTMLElement
    const input = root.querySelector<HTMLInputElement>('#auth-password')!
    fixture.componentInstance.password = 'example-password'
    root.querySelector<HTMLButtonElement>('[aria-controls="auth-password"]')!.click()
    fixture.detectChanges()
    expect(input.type).toBe('text')
    expect(input.value).toBe('example-password')

    root.querySelector<HTMLButtonElement>('.access-alternate button')!.click()
    fixture.detectChanges()
    expect(input.type).toBe('password')
    expect(input.value).toBe('')
    expect(input.autocomplete).toBe('new-password')
    expect(document.activeElement?.id).toBe('auth-panel-title')
  })

  it('submits credentials through the gateway and clears the password', async () => {
    const auth = createGatewayStub(true)
    auth.signIn.mockResolvedValue({
      user: { id: 'user-1', email: 'person@example.test' },
      requiresEmailConfirmation: false,
    })
    const fixture = createFixture(auth)
    const component = fixture.componentInstance
    component.email = ' person@example.test '
    component.password = 'local-password'

    await component.submit()

    expect(auth.signIn).toHaveBeenCalledWith('person@example.test', 'local-password')
    expect(component.password).toBe('')
    expect(component.message()).toContain('Sesión iniciada')
  })

  it('registers a valid account and asks to confirm the email when there is no session', async () => {
    const auth = createGatewayStub(true)
    auth.signUp.mockResolvedValue({ user: { id: 'user-2', email: 'nueva@example.test' }, requiresEmailConfirmation: true })
    const component = createSignUpFixture(auth).componentInstance
    component.email = 'nueva@example.test'
    component.password = 'clave-segura-1'

    await component.submit()

    expect(auth.signUp).toHaveBeenCalledWith('nueva@example.test', 'clave-segura-1')
    expect(component.message()).toBe('Revisa tu correo para confirmar la cuenta.')
    expect(component.messageIsError()).toBe(false)
    expect(component.password).toBe('')
  })

  it('registers a valid account and confirms the session when the provider signs it in', async () => {
    const auth = createGatewayStub(true)
    auth.signUp.mockResolvedValue({ user: { id: 'user-3', email: 'activa@example.test' }, requiresEmailConfirmation: false })
    const component = createSignUpFixture(auth).componentInstance
    component.email = 'activa@example.test'
    component.password = 'clave-segura-1'

    await component.submit()

    expect(component.message()).toBe('Cuenta creada. Ya puedes explorar Pulso.')
  })

  it('validates the email and password before calling the provider', async () => {
    const auth = createGatewayStub(true)
    const fixture = createSignUpFixture(auth)
    const component = fixture.componentInstance

    component.email = 'persona@correo'
    component.password = 'clave-segura-1'
    await component.submit()
    fixture.detectChanges()
    expect(component.message()).toBe('Escribe un correo válido, por ejemplo nombre@correo.com.')
    expect(fixture.nativeElement.querySelector('#auth-email').getAttribute('aria-invalid')).toBe('true')

    component.email = 'persona@correo.com'
    component.password = 'abc'
    await component.submit()
    fixture.detectChanges()
    expect(component.message()).toBe('La contraseña debe tener al menos 6 caracteres.')
    expect(fixture.nativeElement.querySelector('#auth-password').getAttribute('aria-invalid')).toBe('true')
    expect(auth.signUp).not.toHaveBeenCalled()
  })

  it('explains a password rejected by the provider policy and lets the person retry', async () => {
    const auth = createGatewayStub(true)
    auth.signUp
      .mockRejectedValueOnce(new AuthWeakPasswordError('Password should be at least 8 characters.', 422, ['length']))
      .mockResolvedValueOnce({ user: { id: 'user-4', email: 'reintento@example.test' }, requiresEmailConfirmation: true })
    const fixture = createSignUpFixture(auth)
    const component = fixture.componentInstance
    component.email = 'reintento@example.test'
    component.password = 'corta1'

    await component.submit()
    fixture.detectChanges()
    expect(component.message()).toBe('La contraseña debe tener al menos 8 caracteres.')
    expect(component.isBusy()).toBe(false)
    expect(component.password).toBe('corta1')
    const submit = fixture.nativeElement.querySelector('button[type="submit"]') as HTMLButtonElement
    expect(submit.disabled).toBe(false)

    component.password = 'una-clave-larga-1'
    await component.submit()

    expect(auth.signUp).toHaveBeenCalledTimes(2)
    expect(auth.signUp).toHaveBeenLastCalledWith('reintento@example.test', 'una-clave-larga-1')
    expect(component.message()).toBe('Revisa tu correo para confirmar la cuenta.')
    expect(component.messageIsError()).toBe(false)
  })

  it('does not confirm that an email already has an account', async () => {
    const auth = createGatewayStub(true)
    auth.signUp.mockRejectedValue(new AuthApiError('User already registered', 422, 'user_already_exists'))
    const component = createSignUpFixture(auth).componentInstance
    component.email = 'existente@example.test'
    component.password = 'clave-segura-1'

    await component.submit()

    expect(component.message()).toBe('No pudimos crear una cuenta con ese correo. Si ya tienes una cuenta, inicia sesión.')
    expect(component.message()).not.toContain('registered')
  })

  it('shows the neutral existing-account message when the provider error arrives without a code', async () => {
    const auth = createGatewayStub(true)
    auth.signUp.mockRejectedValue(new AuthApiError('User already registered', 422, undefined))
    const component = createSignUpFixture(auth).componentInstance
    component.email = 'existente@example.test'
    component.password = 'clave-segura-1'

    await component.submit()

    expect(component.message()).toBe('No pudimos crear una cuenta con ese correo. Si ya tienes una cuenta, inicia sesión.')
  })

  it('explains rate limits and unexpected provider errors without showing the raw message', async () => {
    const auth = createGatewayStub(true)
    auth.signUp
      .mockRejectedValueOnce(new AuthApiError('Email rate limit exceeded', 429, 'over_email_send_rate_limit'))
      .mockRejectedValueOnce(new AuthApiError('Database error saving new user', 500, 'unexpected_failure'))
    const component = createSignUpFixture(auth).componentInstance
    component.email = 'limite@example.test'
    component.password = 'clave-segura-1'

    await component.submit()
    expect(component.message()).toBe('Hubo demasiados intentos. Espera unos minutos e inténtalo de nuevo.')

    await component.submit()
    expect(component.message()).toBe('No pudimos crear la cuenta. Inténtalo de nuevo en unos minutos.')
    expect(component.message()).not.toContain('Database')
    expect(component.isBusy()).toBe(false)
  })

  it('keeps sign-in errors neutral but explains an unconfirmed email', async () => {
    const auth = createGatewayStub(true)
    auth.signIn
      .mockRejectedValueOnce(new AuthApiError('Invalid login credentials', 400, 'invalid_credentials'))
      .mockRejectedValueOnce(new AuthApiError('Email not confirmed', 400, 'email_not_confirmed'))
    const component = createFixture(auth).componentInstance
    component.email = 'persona@example.test'
    component.password = 'clave-incorrecta'

    await component.submit()
    expect(component.message()).toBe('No se pudo iniciar sesión con esos datos.')

    await component.submit()
    expect(component.message()).toBe('Confirma tu correo con el enlace que te enviamos antes de iniciar sesión.')
  })
})

function createGatewayStub(isConfigured: boolean) {
  const session = signal<AuthenticatedUser | null>(null)
  const isLoading = signal(false)

  return {
    isConfigured,
    session,
    isLoading,
    initialize: vi.fn().mockResolvedValue(undefined),
    signIn: vi.fn(),
    signUp: vi.fn(),
    signOut: vi.fn(),
  }
}

function createFixture(auth: ReturnType<typeof createGatewayStub>) {
  TestBed.configureTestingModule({
    imports: [AuthPanelComponent],
    providers: [{ provide: SupabaseAuthGateway, useValue: auth }],
  })

  const fixture = TestBed.createComponent(AuthPanelComponent)
  fixture.detectChanges()
  return fixture
}

function createSignUpFixture(auth: ReturnType<typeof createGatewayStub>) {
  const fixture = createFixture(auth)
  fixture.componentInstance.toggleMode()
  fixture.detectChanges()
  return fixture
}
