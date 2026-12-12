import { provideHttpClient } from '@angular/common/http'
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing'
import { TestBed } from '@angular/core/testing'
import { Subject } from 'rxjs'
import { describe, expect, it } from 'vitest'
import { ConversationLiveUpdates, type ConversationLiveUpdate } from '../data-access/conversation-live-updates'
import { ConversationViewComponent } from './conversation-view'

const conversationId = 'conversation-1'
const currentProfileId = 'profile-current'
const otherProfileId = 'profile-other'
const messagesUrl = `http://localhost:8080/api/v1/conversations/${conversationId}/messages`

function setup() {
  const updates = new Subject<ConversationLiveUpdate>()
  TestBed.configureTestingModule({
    imports: [ConversationViewComponent],
    providers: [
      provideHttpClient(),
      provideHttpClientTesting(),
      { provide: ConversationLiveUpdates, useValue: { watch: () => updates.asObservable() } },
    ],
  })
  const fixture = TestBed.createComponent(ConversationViewComponent)
  fixture.componentRef.setInput('conversationId', conversationId)
  fixture.componentRef.setInput('profileId', currentProfileId)
  fixture.detectChanges()
  return {
    fixture,
    root: fixture.nativeElement as HTMLElement,
    http: TestBed.inject(HttpTestingController),
    updates,
  }
}

function message(overrides: Record<string, unknown> = {}) {
  return {
    id: 'message-1', conversationId, senderProfileId: otherProfileId, messageType: 'TEXT',
    status: 'SENT', body: 'Hola, podemos colaborar.', createdAt: '2026-11-21T10:00:00Z',
    editedAt: null, deletedAt: null, ...overrides,
  }
}

function loadMessages(fixture: ReturnType<typeof setup>['fixture'], http: HttpTestingController, data: unknown[]): void {
  http.expectOne(`${messagesUrl}?offset=0`).flush({
    data,
    meta: { offset: 0, limit: 20, hasMore: false },
  })
  fixture.detectChanges()
}

function liveMessage(id: string, body: string, createdAt: string, senderProfileId = otherProfileId) {
  return {
    id, conversationId, senderProfileId, messageType: 'TEXT' as const,
    status: 'SENT' as const, body, createdAt, editedAt: null, deletedAt: null,
  }
}

describe('ConversationViewComponent', () => {
  it('lets a participant report a non-deleted conversation message', () => {
    const { fixture, root, http } = setup()
    loadMessages(fixture, http, [message()])

    const form = root.querySelector<HTMLFormElement>('pulso-report-form form')
    expect(form).not.toBeNull()
    form!.querySelector<HTMLSelectElement>('select')!.value = 'ABUSE'
    form!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))

    const report = http.expectOne('http://localhost:8080/api/v1/reports')
    expect(report.request.method).toBe('POST')
    expect(report.request.body).toEqual({ targetMessageId: 'message-1', reason: 'ABUSE', description: undefined })
    report.flush({ id: 'report-1', status: 'OPEN', createdAt: '2026-11-21T10:01:00Z' })
    fixture.detectChanges()

    expect(root.textContent).toContain('Reporte enviado.')
    http.verify()
  })

  it('lets a participant block the other profile from its conversation message', () => {
    const { fixture, root, http } = setup()
    loadMessages(fixture, http, [message()])

    const action = root.querySelector<HTMLElement>('pulso-profile-block-action')
    expect(action).not.toBeNull()
    expect(action!.textContent).toContain('Bloquear perfil')
    action!.querySelector<HTMLDetailsElement>('details')!.open = true
    action!.querySelectorAll<HTMLButtonElement>('button')[1].click()

    const block = http.expectOne(`http://localhost:8080/api/v1/profiles/${otherProfileId}/block`)
    expect(block.request.method).toBe('POST')
    block.flush(null, { status: 204, statusText: 'No Content' })
    fixture.detectChanges()

    expect(action!.textContent).toContain('Perfil bloqueado')
    http.verify()
  })

  it('keeps deleted messages available for context without offering a report action', () => {
    const { fixture, root, http } = setup()
    loadMessages(fixture, http, [message({ status: 'DELETED', body: null })])

    expect(root.querySelector('pulso-report-form')).toBeNull()
    expect(root.querySelector('pulso-profile-block-action')).not.toBeNull()
    http.verify()
  })

  it('shows a confirmed send immediately across a gap and reconciles it when more history arrives', () => {
    const { fixture, root, http } = setup()
    const earlier = message({ id: 'earlier', body: 'Primero', createdAt: '2026-11-21T10:00:00Z' })
    const between = message({ id: 'between', body: 'Segundo', createdAt: '2026-11-21T10:01:00Z' })
    const delivered = message({ id: 'delivered', body: 'Recibido', senderProfileId: currentProfileId,
      createdAt: '2026-11-21T10:02:00Z' })
    http.expectOne(messagesUrl + '?offset=0').flush({ data: [earlier], meta: { offset: 0, limit: 1, hasMore: true } })
    fixture.detectChanges()
    const field = root.querySelector<HTMLTextAreaElement>('#message-body')!
    field.value = 'Recibido'
    field.dispatchEvent(new Event('input'))
    field.closest('form')!.dispatchEvent(new Event('submit', { cancelable: true }))
    http.expectOne({ method: 'POST', url: messagesUrl }).flush(delivered)
    fixture.detectChanges()
    expect(root.querySelector('.message--mine .bubble')?.textContent?.trim()).toBe('Recibido')
    root.querySelector<HTMLButtonElement>('.history-gap button')!.click()
    http.expectOne(messagesUrl + '?offset=1').flush({
      data: [between, delivered], meta: { offset: 1, limit: 2, hasMore: false },
    })
    fixture.detectChanges()
    expect([...root.querySelectorAll('.bubble')].map(bubble => bubble.textContent?.trim()))
      .toEqual(['Primero', 'Segundo', 'Recibido'])
    expect(root.querySelector('.history-gap')).toBeNull()
    http.verify()
  })

  it('receives live messages and recovers paginated history without duplicates or a manual refresh', () => {
    const { fixture, root, http, updates } = setup()
    const first = liveMessage('first', 'Primero', '2026-11-21T10:00:00Z')
    const middle = liveMessage('middle', 'Segundo', '2026-11-21T10:02:00Z')
    const newest = liveMessage('newest', 'En tiempo real', '2026-11-21T10:03:00Z', currentProfileId)
    http.expectOne(`${messagesUrl}?offset=0`).flush({
      data: [first], meta: { offset: 0, limit: 1, hasMore: true },
    })
    fixture.detectChanges()

    updates.next({ type: 'message', message: newest })
    fixture.detectChanges()
    updates.next({ type: 'message', message: newest })
    fixture.detectChanges()
    expect([...root.querySelectorAll('.bubble')].map(bubble => bubble.textContent?.trim()))
      .toEqual(['Primero', 'En tiempo real'])

    updates.next({ type: 'connected' })
    http.expectOne(`${messagesUrl}?offset=1`).flush({
      data: [middle], meta: { offset: 1, limit: 1, hasMore: true },
    })
    http.expectOne(`${messagesUrl}?offset=2`).flush({
      data: [newest], meta: { offset: 2, limit: 1, hasMore: false },
    })
    fixture.detectChanges()

    expect([...root.querySelectorAll('.bubble')].map(bubble => bubble.textContent?.trim()))
      .toEqual(['Primero', 'Segundo', 'En tiempo real'])
    expect(root.querySelectorAll('.message')).toHaveLength(3)
    expect([...root.querySelectorAll('button')].some(button => button.textContent?.includes('Actualizar'))).toBe(false)
    http.verify()
  })

})
