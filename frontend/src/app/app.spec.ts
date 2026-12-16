import { signal } from '@angular/core'
import { provideHttpClient } from '@angular/common/http'
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing'
import { provideRouter, Router } from '@angular/router'
import { appRoutes } from './app.routes'
import { mockStartups } from './features/discovery/data-access/mock-startups'
import { MOCK_PUBLIC_PROJECTS } from './features/discovery/data-access/mock-public-projects'
import { TestBed } from '@angular/core/testing'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { SupabaseAuthGateway } from './core/auth/supabase-auth.gateway'
import type { AuthenticatedUser } from './core/auth/supabase-auth.gateway'
import { AppComponent } from './app'
import { currentLanguage } from './core/i18n/language'
import { FeatureFlagsService } from './core/feature-flags/feature-flags.service'
import { PulsoSession } from './features/discovery/application/pulso-session'
import { emptyReferenceCatalogs } from './features/discovery/domain/catalog'
import { intentionOptions, projectStageOptions, type OnboardingIntention, type ProjectStage } from './features/discovery/domain/preferences'

afterEach(() => {
  history.replaceState(null, '', '/')
  localStorage.clear()
  currentLanguage.set('es')
})

beforeEach(() => {
  TestBed.configureTestingModule({ providers: [provideRouter(appRoutes)] })
})

describe('AppComponent', () => {
  it('navigates to the profile route when Profile is selected', async () => {
    const session = createSessionStub()
    session.hasStarted.set(true)
    session.goToView = vi.fn((view: string) => session.activeView.set(view))
    const auth = createAuthStub()
    auth.session.set({ id: 'profile-1', email: 'demo@example.test' })
    TestBed.configureTestingModule({
      imports: [AppComponent],
      providers: [
        provideHttpClient(), provideHttpClientTesting(),
        { provide: FeatureFlagsService, useValue: createFeatureFlagsStub() },
        { provide: PulsoSession, useValue: session },
        { provide: SupabaseAuthGateway, useValue: auth },
      ],
    })

    const fixture = TestBed.createComponent(AppComponent)
    fixture.detectChanges()
    const http = TestBed.inject(HttpTestingController)
    flushUnread(http)
    fixture.nativeElement.querySelector('button.nav-profile').click()
    fixture.detectChanges()
    await fixture.whenStable()
    fixture.detectChanges()
    expect(fixture.nativeElement.querySelector('pulso-profile-view')).not.toBeNull()
    expect(TestBed.inject(Router).url).toBe('/perfil')
    expect(auth.session()?.id).toBe('profile-1')
    expect(session.resetForUserChange).not.toHaveBeenCalled()
    fixture.destroy()
  })

  it.each([
    ['es', 'Pulso · Tu perfil'],
    ['en', 'Pulso · Your profile'],
  ])('sets the profile tab title in %s', (language, expectedTitle) => {
    const session = createSessionStub()
    session.hasStarted.set(true)
    session.activeView.set('profile')
    const auth = createAuthStub()
    auth.session.set({ id: 'profile-1', email: 'demo@example.test' })
    currentLanguage.set(language as 'es' | 'en')
    TestBed.configureTestingModule({
      imports: [AppComponent],
      providers: [
        provideHttpClient(), provideHttpClientTesting(),
        { provide: FeatureFlagsService, useValue: createFeatureFlagsStub() },
        { provide: PulsoSession, useValue: session },
        { provide: SupabaseAuthGateway, useValue: auth },
      ],
    })

    const fixture = TestBed.createComponent(AppComponent)
    fixture.detectChanges()

    expect(document.title).toBe(expectedTitle)
    fixture.destroy()
  })

  it('keeps the profile route protected and restores it after authentication and reload', async () => {
    history.replaceState(null, '', '/perfil')
    const session = createSessionStub()
    session.hasStarted.set(true)
    session.goToView = vi.fn((view: string) => session.activeView.set(view))
    const auth = createAuthStub()
    TestBed.configureTestingModule({
      imports: [AppComponent],
      providers: [
        provideHttpClient(), provideHttpClientTesting(),
        { provide: FeatureFlagsService, useValue: createFeatureFlagsStub() },
        { provide: PulsoSession, useValue: session },
        { provide: SupabaseAuthGateway, useValue: auth },
      ],
    })

    const fixture = TestBed.createComponent(AppComponent)
    fixture.detectChanges()
    expect(fixture.nativeElement.querySelector('pulso-auth-page')).not.toBeNull()
    expect(fixture.nativeElement.querySelector('pulso-profile-view')).toBeNull()
    expect(location.pathname).toBe('/perfil')

    auth.session.set({ id: 'profile-1', email: 'demo@example.test' })
    fixture.detectChanges()
    await fixture.whenStable()
    fixture.detectChanges()
    const http = TestBed.inject(HttpTestingController)
    flushUnread(http)
    http.expectOne('http://localhost:8080/api/v1/me')
      .flush({}, { status: 503, statusText: 'Unavailable' })
    fixture.detectChanges()
    expect(fixture.nativeElement.querySelector('pulso-profile-view')).not.toBeNull()
    expect(auth.session()?.id).toBe('profile-1')
    expect(location.pathname).toBe('/perfil')
    fixture.destroy()

    const refreshed = TestBed.createComponent(AppComponent)
    refreshed.detectChanges()
    await refreshed.whenStable()
    refreshed.detectChanges()
    expect(refreshed.nativeElement.querySelector('pulso-profile-view')).not.toBeNull()
    expect(auth.session()?.id).toBe('profile-1')
    http.expectOne('http://localhost:8080/api/v1/me')
      .flush({}, { status: 503, statusText: 'Unavailable' })
    flushUnread(http)
    http.verify()
    refreshed.destroy()
  })

  it('restores profile and discovery on browser back and forward events', async () => {
    history.replaceState({ pulsoView: 'discover' }, '', '/')
    const session = createSessionStub()
    session.hasStarted.set(true)
    session.goToView = vi.fn((view: string) => session.activeView.set(view))
    const auth = createAuthStub()
    auth.session.set({ id: 'profile-1', email: 'demo@example.test' })
    TestBed.configureTestingModule({
      imports: [AppComponent],
      providers: [
        provideHttpClient(), provideHttpClientTesting(),
        { provide: FeatureFlagsService, useValue: createFeatureFlagsStub() },
        { provide: PulsoSession, useValue: session },
        { provide: SupabaseAuthGateway, useValue: auth },
      ],
    })

    const fixture = TestBed.createComponent(AppComponent)
    fixture.detectChanges()
    const http = TestBed.inject(HttpTestingController)
    const render = async () => {
      fixture.detectChanges()
      await fixture.whenStable()
      fixture.detectChanges()
    }
    flushUnread(http)
    fixture.nativeElement.querySelector('button.nav-profile').click()
    await render()
    expect(TestBed.inject(Router).url).toBe('/perfil')
    expect(document.title).toBe('Pulso · Tu perfil')
    http.expectOne('http://localhost:8080/api/v1/me')
      .flush({}, { status: 503, statusText: 'Unavailable' })

    fixture.nativeElement.querySelector('button.desktop-nav__brand').click()
    await render()
    expect(TestBed.inject(Router).url).toBe('/')
    expect(fixture.nativeElement.querySelector('pulso-profile-view')).toBeNull()
    expect(fixture.nativeElement.querySelector('pulso-discovery-view')).not.toBeNull()

    history.replaceState({ pulsoView: 'profile' }, '', '/perfil')
    window.dispatchEvent(new PopStateEvent('popstate', { state: history.state }))
    await render()
    expect(fixture.nativeElement.querySelector('pulso-profile-view')).not.toBeNull()
    expect(document.title).toBe('Pulso · Tu perfil')
    http.expectOne('http://localhost:8080/api/v1/me')
      .flush({}, { status: 503, statusText: 'Unavailable' })

    history.replaceState({ pulsoView: 'discover' }, '', '/')
    window.dispatchEvent(new PopStateEvent('popstate', { state: history.state }))
    await render()
    expect(fixture.nativeElement.querySelector('pulso-discovery-view')).not.toBeNull()

    history.replaceState({ pulsoView: 'profile' }, '', '/perfil')
    window.dispatchEvent(new PopStateEvent('popstate', { state: history.state }))
    await render()
    expect(fixture.nativeElement.querySelector('pulso-profile-view')).not.toBeNull()
    http.expectOne('http://localhost:8080/api/v1/me')
      .flush({}, { status: 503, statusText: 'Unavailable' })

    history.replaceState({ pulsoView: 'discover' }, '', '/')
    window.dispatchEvent(new PopStateEvent('popstate', { state: history.state }))
    await render()
    expect(fixture.nativeElement.querySelector('pulso-discovery-view')).not.toBeNull()
    http.verify()
    fixture.destroy()
  })

  it.each(['invitation', 'invite'])('accepts the %s link before onboarding and removes its secret from the location', (parameter) => {
    history.replaceState(null, '', '/#' + parameter + '=private-token')
    const session = createSessionStub()
    const auth = createAuthStub()
    auth.session.set({ id: 'invitee-1', email: 'ada@example.test' })
    TestBed.configureTestingModule({ imports: [AppComponent], providers: [
      provideHttpClient(), provideHttpClientTesting(),
      { provide: FeatureFlagsService, useValue: createFeatureFlagsStub() },
      { provide: PulsoSession, useValue: session }, { provide: SupabaseAuthGateway, useValue: auth },
    ] })
    const fixture = TestBed.createComponent(AppComponent)
    fixture.detectChanges()
    expect(location.hash).toBe('')
    expect(fixture.nativeElement.querySelector('pulso-onboarding')).toBeNull()
    expect(fixture.nativeElement.innerHTML).not.toContain('private-token')
    fixture.nativeElement.querySelector('[data-action=accept]').click()
    const http = TestBed.inject(HttpTestingController)
    flushUnread(http)
    http.expectOne('http://localhost:8080/api/v1/project-members/accept')
      .flush({ projectId: 'project-1', role: 'MEMBER', membershipStatus: 'ACTIVE' })
    fixture.detectChanges()
    expect(fixture.nativeElement.textContent).toContain('Ya formas parte del equipo')
    http.verify()
  })

  it('keeps the document title and language in step with the chosen language', () => {
    const auth = createAuthStub()
    TestBed.configureTestingModule({
      imports: [AppComponent],
      providers: [
        provideHttpClient(), provideHttpClientTesting(),
        { provide: FeatureFlagsService, useValue: createFeatureFlagsStub() },
        { provide: PulsoSession, useValue: createSessionStub() },
        { provide: SupabaseAuthGateway, useValue: auth },
      ],
    })
    const fixture = TestBed.createComponent(AppComponent)
    fixture.detectChanges()
    expect(document.title).toBe('Pulso · Descubre lo que está creciendo')

    currentLanguage.set('en')
    fixture.detectChanges()

    expect(document.title).toBe('Pulso · Discover what is growing')
    fixture.destroy()
  })

  it('restores the collection on reload and opens Messages with the workspace shortcut', async () => {
    history.replaceState({ pulsoView: 'saved' }, '', '/')
    const session = createSessionStub()
    session.hasStarted.set(true)
    session.goToView = vi.fn((view: string) => session.activeView.set(view))
    const auth = createAuthStub()
    auth.session.set({ id: 'profile-1', email: 'demo@example.test' })
    TestBed.configureTestingModule({
      imports: [AppComponent],
      providers: [
        provideHttpClient(), provideHttpClientTesting(),
        { provide: FeatureFlagsService, useValue: createFeatureFlagsStub() },
        { provide: PulsoSession, useValue: session }, { provide: SupabaseAuthGateway, useValue: auth },
      ],
    })
    const fixture = TestBed.createComponent(AppComponent)
    fixture.detectChanges()
    expect(fixture.nativeElement.querySelector('pulso-saved-view')).not.toBeNull()
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'M', shiftKey: true, altKey: true }))
    fixture.detectChanges()
    await fixture.whenStable()
    fixture.detectChanges()
    expect(TestBed.inject(Router).url).toBe('/conversaciones')
    expect(fixture.nativeElement.querySelector('pulso-messages-view')).not.toBeNull()
    history.replaceState({ pulsoView: 'saved' }, '', '/')
    window.dispatchEvent(new PopStateEvent('popstate'))
    fixture.detectChanges()
    expect(fixture.nativeElement.querySelector('pulso-saved-view')).not.toBeNull()
    fixture.destroy()
  })

  it.each([
    ['saved', '/', 'pulso-saved-view', 'desktop-nav__brand'],
    ['messages', '/conversaciones', 'pulso-messages-view', 'desktop-nav__brand'],
    ['saved', '/', 'pulso-saved-view', 'mobile-brand'],
    ['messages', '/conversaciones', 'pulso-messages-view', 'mobile-brand'],
  ])('returns from %s (%s, %s) to Discover through %s and restores both history entries', async (view, path, selector, brandClass) => {
    history.replaceState({ pulsoView: view }, '', path)
    const session = createSessionStub()
    session.hasStarted.set(true)
    session.goToView = vi.fn((destination: string) => session.activeView.set(destination))
    session.searchQuery.set('solar')
    session.clearSearch = vi.fn(() => session.searchQuery.set(''))
    const auth = createAuthStub()
    auth.session.set({ id: 'profile-1', email: 'demo@example.test' })
    TestBed.configureTestingModule({
      imports: [AppComponent],
      providers: [provideHttpClient(), provideHttpClientTesting(),
        { provide: FeatureFlagsService, useValue: createFeatureFlagsStub() },
        { provide: PulsoSession, useValue: session },
        { provide: SupabaseAuthGateway, useValue: auth },
      ],
    })
    const fixture = TestBed.createComponent(AppComponent)
    const root: HTMLElement = fixture.nativeElement
    const http = TestBed.inject(HttpTestingController)
    const render = async () => {
      fixture.detectChanges()
      await fixture.whenStable()
      fixture.detectChanges()
    }
    const flushMessages = () => {
      if (view !== 'messages') return
      const requests = http.match(request => request.url.includes('/connection-intents/'))
      expect(requests).toHaveLength(2)
      requests.forEach(request => request.flush([]))
    }
    await render()
    flushUnread(http)
    flushMessages()
    expect(root.querySelector(selector)).not.toBeNull()
    const previousState = history.state
    const previousPath = location.pathname
    const push = vi.spyOn(history, 'pushState')
    try {
      const brand = root.querySelector<HTMLButtonElement>(`button.${brandClass}`)!
      brand.click()
      await render()
      expect(session.activeView()).toBe('discover')
      expect(root.querySelector('pulso-discovery-view')).not.toBeNull()
      expect(root.querySelector('pulso-startup-card')).not.toBeNull()
      expect(session.searchQuery()).toBe('')
      expect(root.querySelector(selector)).toBeNull()
      expect(root.querySelector('.desktop-nav__item[aria-current="page"]')?.textContent).toContain('Descubrir')
      expect(root.querySelector('.mobile-nav__item[aria-current="page"]')?.textContent).toContain('Descubrir')
      expect(TestBed.inject(Router).url).toBe('/')
      if (path === '/') expect(history.state.pulsoView).toBe('discover')
      const expectedPushes = path === '/' ? 1 : 0
      expect(push).toHaveBeenCalledTimes(expectedPushes)
      const discoverState = path === '/'
        ? history.state
        : { ...history.state, pulsoView: 'discover' }
      brand.click()
      expect(push).toHaveBeenCalledTimes(expectedPushes)

      // Replay the browser's popstate entries, as in the existing workspace tests.
      history.replaceState(previousState, '', previousPath)
      window.dispatchEvent(new PopStateEvent('popstate', { state: previousState }))
      await render()
      flushMessages()
      expect(root.querySelector(selector)).not.toBeNull()
      history.replaceState(discoverState, '', '/')
      window.dispatchEvent(new PopStateEvent('popstate', { state: discoverState }))
      await render()
      expect(root.querySelector('pulso-discovery-view')).not.toBeNull()
      expect(push).toHaveBeenCalledTimes(expectedPushes)
      http.verify()
    } finally {
      push.mockRestore()
      fixture.destroy()
    }
  })

  it.each(['local', 'linked'])('returns to Discover from an open %s project detail', async (kind) => {
    history.replaceState(kind === 'linked'
      ? { pulsoView: 'saved', pulsoBackgroundPath: '/' }
      : { pulsoView: 'saved' }, '', kind === 'linked' ? '/proyectos/eco-pack' : '/')
    const session = createSessionStub()
    session.hasStarted.set(true)
    session.goToView = vi.fn((destination: string) => session.activeView.set(destination))
    const auth = createAuthStub()
    auth.session.set({ id: 'profile-1', email: 'demo@example.test' })
    TestBed.configureTestingModule({
      imports: [AppComponent],
      providers: [provideHttpClient(), provideHttpClientTesting(),
        { provide: FeatureFlagsService, useValue: createFeatureFlagsStub() },
        { provide: PulsoSession, useValue: session },
        { provide: SupabaseAuthGateway, useValue: auth },
      ],
    })
    const fixture = TestBed.createComponent(AppComponent)
    const root: HTMLElement = fixture.nativeElement
    fixture.detectChanges()
    await fixture.whenStable()
    fixture.detectChanges()
    const http = TestBed.inject(HttpTestingController)
    flushUnread(http)
    if (kind === 'local') {
      root.querySelector<HTMLButtonElement>('pulso-saved-view .collection-card__select')!.click()
      fixture.detectChanges()
    }
    const request = http.expectOne(`http://localhost:8080/api/v1/projects/${kind === 'linked' ? 'eco-pack' : mockStartups[0].id}`)
    const brand = root.querySelector<HTMLButtonElement>('[role="dialog"] .project-sheet__brand')!
    expect(brand).not.toBeNull()
    expect(brand.getAttribute('aria-label')).toBe('Pulso: ir a Descubrir')
    brand.click()
    fixture.detectChanges()
    await fixture.whenStable()
    fixture.detectChanges()
    expect(request.cancelled).toBe(true)
    expect(root.querySelector('pulso-public-project-detail')).toBeNull()
    expect(root.querySelector('pulso-discovery-view')).not.toBeNull()
    expect(session.activeView()).toBe('discover')
    expect(fixture.componentInstance.selectedStartup()).toBeNull()
    expect(fixture.componentInstance.linkedProjectId()).toBeNull()
    expect(TestBed.inject(Router).url).toBe('/')
    http.verify()
    fixture.destroy()
  })

  it('shows the standalone Auth page before the authenticated application', () => {
    const session = createSessionStub()
    const auth = createAuthStub()

    TestBed.configureTestingModule({
      imports: [AppComponent],
      providers: [
        provideHttpClient(), provideHttpClientTesting(),
        { provide: FeatureFlagsService, useValue: createFeatureFlagsStub() },
        { provide: PulsoSession, useValue: session },
        { provide: SupabaseAuthGateway, useValue: auth },
      ],
    })

    const fixture = TestBed.createComponent(AppComponent)
    fixture.detectChanges()

    expect(fixture.nativeElement.querySelector('pulso-auth-page')).not.toBeNull()
    expect(session.loadReferenceCatalogs).not.toHaveBeenCalled()
    expect(auth.initialize).toHaveBeenCalled()
  })

  it('keeps the signed-out language selector hidden while flags load and when disabled', async () => {
    TestBed.configureTestingModule({
      imports: [AppComponent],
      providers: [
        provideHttpClient(), provideHttpClientTesting(),
        { provide: PulsoSession, useValue: createSessionStub() },
        { provide: SupabaseAuthGateway, useValue: createAuthStub() },
      ],
    })
    const fixture = TestBed.createComponent(AppComponent)
    fixture.detectChanges()
    const http = TestBed.inject(HttpTestingController)

    expect(fixture.nativeElement.querySelector('pulso-auth-page')).not.toBeNull()
    expect(fixture.nativeElement.querySelector('pulso-language-switcher')).toBeNull()

    http.expectOne('http://localhost:8080/api/v1/feature-flags').flush({ flags: [
      { key: 'language_switcher', enabled: false },
      { key: 'project_creation', enabled: true },
    ] })
    await fixture.whenStable()
    fixture.detectChanges()

    expect(fixture.nativeElement.querySelector('pulso-language-switcher')).toBeNull()
    http.verify()
    fixture.destroy()
  })

  it('shows the signed-out language selector only after flags load enabled', async () => {
    TestBed.configureTestingModule({
      imports: [AppComponent],
      providers: [
        provideHttpClient(), provideHttpClientTesting(),
        { provide: PulsoSession, useValue: createSessionStub() },
        { provide: SupabaseAuthGateway, useValue: createAuthStub() },
      ],
    })
    const fixture = TestBed.createComponent(AppComponent)
    fixture.detectChanges()
    const http = TestBed.inject(HttpTestingController)

    expect(fixture.nativeElement.querySelector('pulso-language-switcher')).toBeNull()
    http.expectOne('http://localhost:8080/api/v1/feature-flags').flush({ flags: [
      { key: 'language_switcher', enabled: true },
      { key: 'project_creation', enabled: true },
    ] })
    await fixture.whenStable()
    fixture.detectChanges()

    expect(fixture.nativeElement.querySelector('pulso-language-switcher')).not.toBeNull()
    http.verify()
    fixture.destroy()
  })

  it('keeps the signed-out language selector hidden when flag loading fails', async () => {
    TestBed.configureTestingModule({
      imports: [AppComponent],
      providers: [
        provideHttpClient(), provideHttpClientTesting(),
        { provide: PulsoSession, useValue: createSessionStub() },
        { provide: SupabaseAuthGateway, useValue: createAuthStub() },
      ],
    })
    const fixture = TestBed.createComponent(AppComponent)
    fixture.detectChanges()
    const http = TestBed.inject(HttpTestingController)

    http.expectOne('http://localhost:8080/api/v1/feature-flags')
      .flush({ detail: 'unavailable' }, { status: 503, statusText: 'Unavailable' })
    await fixture.whenStable()
    fixture.detectChanges()

    expect(fixture.nativeElement.querySelector('pulso-auth-page')).not.toBeNull()
    expect(fixture.nativeElement.querySelector('pulso-language-switcher')).toBeNull()
    http.verify()
    fixture.destroy()
  })

  it.each([
    ['discover', 'close'], ['discover', 'backdrop'], ['discover', 'escape'],
    ['saved', 'close'], ['saved', 'backdrop'], ['saved', 'escape'],
  ])('opens server detail from %s and dismisses via %s without losing the feed or persisted decisions', async (view, dismissal) => {
    const session = createSessionStub()
    const auth = createAuthStub()
    auth.session.set({ id: 'user-1', email: 'person@example.test' })
    session.hasStarted.set(true)
    session.activeView.set(view)
    session.savedIds.set([mockStartups[0].id])
    session.interestedIds.set([mockStartups[1].id])
    TestBed.configureTestingModule({
      imports: [AppComponent],
      providers: [provideHttpClient(), provideHttpClientTesting(),
        { provide: FeatureFlagsService, useValue: createFeatureFlagsStub() },
        { provide: PulsoSession, useValue: session },
        { provide: SupabaseAuthGateway, useValue: auth },
      ],
    })
    const fixture = TestBed.createComponent(AppComponent)
    fixture.detectChanges()
    await fixture.whenStable()
    fixture.detectChanges()
    const feed = session.feed()
    const trigger = view === 'saved'
      ? fixture.nativeElement.querySelector('pulso-saved-view .collection-card__select')
      : fixture.nativeElement.querySelector('pulso-startup-card .discovery-card__profile-link')
    expect(trigger).not.toBeNull()
    trigger.focus()
    trigger.click()
    fixture.detectChanges()
    const http = TestBed.inject(HttpTestingController)
    flushUnread(http)
    http.expectOne(`http://localhost:8080/api/v1/projects/${mockStartups[0].id}`).flush({ data: MOCK_PUBLIC_PROJECTS['eco-pack'] })
    fixture.detectChanges()
    http.expectOne(`http://localhost:8080/api/v1/me/project-feedback/${MOCK_PUBLIC_PROJECTS['eco-pack'].id}`)
      .flush({ feedbackType: null })
    fixture.detectChanges()
    expect(fixture.nativeElement.querySelector('pulso-public-project-detail')).not.toBeNull()
    expect(fixture.nativeElement.querySelector('[role="dialog"]')).not.toBeNull()
    if (dismissal === 'escape') {
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', cancelable: true }))
    } else {
      const selector = dismissal === 'backdrop' ? '.modal-backdrop' : 'button[aria-label="Cerrar detalle del proyecto"]'
      fixture.nativeElement.querySelector(`pulso-public-project-detail ${selector}`).click()
    }
    fixture.detectChanges()
    expect(fixture.nativeElement.querySelector('pulso-public-project-detail')).toBeNull()
    expect(document.activeElement).toBe(trigger)
    expect(session.activeView()).toBe(view)
    expect(session.feed()).toBe(feed)
    expect(session.savedIds()).toEqual([mockStartups[0].id])
    expect(session.interestedIds()).toEqual([mockStartups[1].id])
    http.verify()
  })

  it('loads reference catalogs when authentication becomes available', () => {
    const session = createSessionStub()
    const auth = createAuthStub()

    TestBed.configureTestingModule({
      imports: [AppComponent],
      providers: [
        provideHttpClient(), provideHttpClientTesting(),
        { provide: FeatureFlagsService, useValue: createFeatureFlagsStub() },
        { provide: PulsoSession, useValue: session },
        { provide: SupabaseAuthGateway, useValue: auth },
      ],
    })

    const fixture = TestBed.createComponent(AppComponent)
    fixture.detectChanges()

    auth.session.set({ id: 'user-1', email: 'person@example.test' })
    fixture.detectChanges()

    expect(session.loadReferenceCatalogs).toHaveBeenCalledOnce()
    expect(session.loadOnboardingPreferences).toHaveBeenCalledOnce()
    expect(session.loadProjectCollections).toHaveBeenCalledOnce()
  })

  it('refreshes shared feature flags when the browser window regains focus', () => {
    const flags = createFeatureFlagsStub()
    TestBed.configureTestingModule({
      imports: [AppComponent],
      providers: [provideHttpClient(), provideHttpClientTesting(),
        { provide: FeatureFlagsService, useValue: flags },
        { provide: PulsoSession, useValue: createSessionStub() },
        { provide: SupabaseAuthGateway, useValue: createAuthStub() },
      ],
    })
    const fixture = TestBed.createComponent(AppComponent)
    fixture.detectChanges()
    expect(flags.load).toHaveBeenCalledOnce()

    window.dispatchEvent(new Event('focus'))

    expect(flags.load).toHaveBeenCalledTimes(2)
    fixture.destroy()
  })

  it('keeps language and project creation controls hidden until flags load', () => {
    const session = createSessionStub()
    const auth = createAuthStub()
    const flags = createFeatureFlagsStub({ language_switcher: false, project_creation: false })
    flags.load.mockReturnValue(new Promise<void>(() => undefined))
    session.goToView = vi.fn((view: string) => session.activeView.set(view))
    auth.session.set({ id: 'user-1', email: 'person@example.test' })
    session.hasStarted.set(true)
    TestBed.configureTestingModule({
      imports: [AppComponent],
      providers: [provideHttpClient(), provideHttpClientTesting(),
        { provide: FeatureFlagsService, useValue: flags },
        { provide: PulsoSession, useValue: session },
        { provide: SupabaseAuthGateway, useValue: auth },
      ],
    })

    const fixture = TestBed.createComponent(AppComponent)
    fixture.detectChanges()

    expect(fixture.nativeElement.querySelector('pulso-language-switcher')).toBeNull()
    expect(fixture.nativeElement.querySelector('pulso-navigation-bar')?.textContent).not.toContain('Crear proyecto')
    expect(flags.load).toHaveBeenCalledOnce()

    session.activeView.set('create-project')
    fixture.detectChanges()
    expect(session.activeView()).toBe('discover')
    expect(fixture.nativeElement.querySelector('pulso-project-create-form')).toBeNull()
    fixture.destroy()
  })

  it('returns to discovery if project creation is disabled while its view is active', async () => {
    const session = createSessionStub()
    const auth = createAuthStub()
    const flags = createFeatureFlagsStub({ language_switcher: true, project_creation: true })
    auth.session.set({ id: 'user-1', email: 'person@example.test' })
    session.hasStarted.set(true)
    session.activeView.set('create-project')
    session.goToView = vi.fn((view: string) => session.activeView.set(view))
    TestBed.configureTestingModule({
      imports: [AppComponent],
      providers: [provideHttpClient(), provideHttpClientTesting(),
        { provide: FeatureFlagsService, useValue: flags },
        { provide: PulsoSession, useValue: session },
        { provide: SupabaseAuthGateway, useValue: auth },
      ],
    })

    const fixture = TestBed.createComponent(AppComponent)
    fixture.detectChanges()
    await fixture.whenStable()
    fixture.detectChanges()
    expect(fixture.nativeElement.querySelector('pulso-language-switcher')).not.toBeNull()
    expect(fixture.nativeElement.querySelector('pulso-project-create-form')).not.toBeNull()

    flags.values.set({ language_switcher: true, project_creation: false })
    fixture.detectChanges()

    expect(session.activeView()).toBe('discover')
    expect(session.goToView).toHaveBeenCalledWith('discover')
    expect(fixture.nativeElement.querySelector('pulso-project-create-form')).toBeNull()
    fixture.destroy()
  })
})

function flushUnread(http: HttpTestingController): void {
  http.expectOne('http://localhost:8080/api/v1/me/notifications?offset=0&limit=1')
    .flush({ data: [], meta: { unreadCount: 0 } })
}

function createFeatureFlagsStub(initial = { language_switcher: true, project_creation: true }) {
  const values = signal(initial)
  return {
    values,
    isLoaded: signal(false),
    isLoading: signal(false),
    hasError: signal(false),
    isEnabled: (key: 'language_switcher' | 'project_creation') => values()[key],
    load: vi.fn().mockResolvedValue(undefined),
    update: vi.fn(),
  }
}

function createSessionStub() {
  return {
    intentionOptions: signal(intentionOptions),
    referenceCatalogs: signal(emptyReferenceCatalogs()),
    areCatalogsLoading: signal(false),
    hasLoadedReferenceCatalogs: signal(false),
    catalogsErrorMessage: signal<string | null>(null),
    selectedInterests: signal([]),
    selectedIntentions: signal<OnboardingIntention[]>([]),
    selectedTags: signal([]),
    selectedSkills: signal([]),
    isEditingPreferences: signal(false),
    preferenceValidationMessage: signal<string | null>(null),
    selectedSectorIds: signal<string[]>([]),
    selectedTagIds: signal<string[]>([]),
    selectedSkillIds: signal<string[]>([]),
    stageOptions: signal(projectStageOptions),
    selectedStageIds: signal<ProjectStage[]>([]),
    arePreferencesLoading: signal(false),
    hasLoadedPreferences: signal(false),
    preferencesErrorMessage: signal<string | null>(null),
    arePreferencesSaving: signal(false),
    preferencesSaveErrorMessage: signal<string | null>(null),
    preferencesSavedMessage: signal<string | null>(null),
    hasStarted: signal(false),
    activeView: signal('discover'),
    feed: signal(mockStartups.slice(0, 2)),
    catalog: signal(mockStartups.slice(0, 2)),
    currentStartup: signal(mockStartups[0]),
    activeSignals: signal<string[]>([]),
    errorMessage: signal<string | null>(null),
    isLoading: signal(false),
    savedStartups: signal([mockStartups[0]]),
    interestedStartups: signal([mockStartups[1]]),
    savedCount: signal(1),
    interestedCount: signal(1),
    savedHasMore: signal(false),
    interestedHasMore: signal(false),
    hasLoadedSavedProjects: signal(true),
    hasLoadedInterestedProjects: signal(true),
    isLoadingSavedProjects: signal(false),
    isLoadingInterestedProjects: signal(false),
    savedProjectsErrorMessage: signal<string | null>(null),
    interestedProjectsErrorMessage: signal<string | null>(null),
    isSavingInteraction: signal(false),
    interactionErrorMessage: signal<string | null>(null),
    feedRemaining: signal(2),
    totalStartups: signal(2),
    getReason: () => 'Proyecto recomendado',
    savedIds: signal<string[]>([]),
    isSearching: signal(false),
    searchError: signal<string | null>(null),
    searchHasMore: signal(false),
    searchQuery: signal(''),
    searchResults: signal([]),
    searchTotal: signal(0),
    searchFilters: signal({}),
    updateFilters: vi.fn(),
    search: vi.fn(),
    loadMoreSearch: vi.fn(),
    retrySearch: vi.fn(),
    clearSearch: vi.fn(),
    interestedIds: signal<string[]>([]),
    loadReferenceCatalogs: vi.fn().mockResolvedValue(undefined),
    loadOnboardingPreferences: vi.fn().mockResolvedValue(undefined),
    loadProjectCollections: vi.fn().mockResolvedValue(undefined),
    resetForUserChange: vi.fn(),
    goToView: vi.fn(),
    openProjectDetail: vi.fn(),
    closeProjectDetail: vi.fn(),
    toggleSaved: vi.fn(),
    makeDecision: vi.fn(),
    retryInteraction: vi.fn(),
    retryDiscovery: vi.fn(),
    restartDiscovery: vi.fn(),
    retrySavedProjects: vi.fn(),
    retryInterestedProjects: vi.fn(),
    loadMoreSavedProjects: vi.fn(),
    loadMoreInterestedProjects: vi.fn(),
    toggleIntention: vi.fn(),
    changeSkillProficiency: vi.fn(),
    editPreferences: vi.fn(),
    cancelPreferencesEditing: vi.fn(),
    toggleSector: vi.fn(),
    toggleTag: vi.fn(),
    toggleSkill: vi.fn(),
    toggleStage: vi.fn(),
    retryReferenceCatalogs: vi.fn(),
    retryOnboardingPreferences: vi.fn(),
    retryPreferencesSave: vi.fn(),
    startDiscovery: vi.fn(),
  }
}

function createAuthStub() {
  return {
    isConfigured: true,
    session: signal<AuthenticatedUser | null>(null),
    isLoading: signal(false),
    initialize: vi.fn().mockResolvedValue(undefined),
    signIn: vi.fn(),
    signUp: vi.fn(),
    signOut: vi.fn(),
  }
}
