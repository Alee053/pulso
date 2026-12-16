import { TestBed } from '@angular/core/testing'
import { signal } from '@angular/core'
import { ReconnectionTimeMode, type Client, type IMessage, type StompConfig } from '@stomp/stompjs'
import { describe, expect, it, vi } from 'vitest'
import { SupabaseAuthGateway } from '../../../core/auth/supabase-auth.gateway'
import { ConversationLiveUpdates, STOMP_CLIENT_FACTORY } from './conversation-live-updates'

describe('ConversationLiveUpdates', () => {
  it('authenticates each connection, subscribes privately, and parses only its conversation events', async () => {
    const client = fakeClient()
    const auth = { getAccessToken: vi.fn()
      .mockResolvedValueOnce('first-token')
      .mockResolvedValueOnce('refreshed-token') }
    let configuration!: StompConfig
    TestBed.configureTestingModule({ providers: [
      { provide: SupabaseAuthGateway, useValue: auth },
      { provide: STOMP_CLIENT_FACTORY, useValue: (value: StompConfig) => {
        configuration = value
        return client
      } },
    ] })

    const received: unknown[] = []
    const subscription = TestBed.inject(ConversationLiveUpdates)
      .watch('conversation-1')
      .subscribe(value => received.push(value))

    expect(client.activate).toHaveBeenCalledOnce()
    expect(configuration.brokerURL).toBe('ws://localhost:8080/ws')
    expect(configuration.reconnectDelay).toBe(1_000)
    expect(configuration.reconnectTimeMode).toBe(ReconnectionTimeMode.EXPONENTIAL)
    expect(configuration.maxReconnectDelay).toBe(30_000)

    await configuration.beforeConnect?.(client)
    expect(client.connectHeaders).toEqual({ Authorization: 'Bearer first-token' })
    await configuration.beforeConnect?.(client)
    expect(client.connectHeaders).toEqual({ Authorization: 'Bearer refreshed-token' })

    configuration.onConnect?.({ headers: {}, body: '', command: 'CONNECTED' } as IMessage)
    expect(client.subscribe).toHaveBeenCalledWith(
      '/user/queue/conversations/conversation-1',
      expect.any(Function),
    )
    const onMessage = client.subscribe.mock.calls[0][1]
    onMessage({ body: JSON.stringify({
      id: 'message-1', conversationId: 'conversation-1', senderProfileId: 'profile-2',
      status: 'SENT', body: 'Hola', createdAt: '2026-12-10T12:00:00Z',
    }) } as IMessage)
    onMessage({ body: JSON.stringify({
      id: 'foreign', conversationId: 'conversation-2', senderProfileId: 'profile-2',
      status: 'SENT', body: 'Privado', createdAt: '2026-12-10T12:00:00Z',
    }) } as IMessage)
    onMessage({ body: '{malformed' } as IMessage)

    expect(received).toEqual([
      { type: 'connected' },
      { type: 'message', message: {
        id: 'message-1', conversationId: 'conversation-1', senderProfileId: 'profile-2',
        status: 'SENT', body: 'Hola', createdAt: '2026-12-10T12:00:00Z',
      } },
    ])

    configuration.onStompError?.({ headers: {}, body: '', command: 'ERROR' } as IMessage)
    expect(client.forceDisconnect).toHaveBeenCalledOnce()
    expect(received.at(-1)).toEqual({ type: 'reconnecting' })

    subscription.unsubscribe()
    expect(client.deactivate).toHaveBeenCalledOnce()
  })

  it('stops without connecting when the current session no longer has an access token', async () => {
    const client = fakeClient()
    let configuration!: StompConfig
    TestBed.configureTestingModule({ providers: [
      { provide: SupabaseAuthGateway, useValue: { getAccessToken: vi.fn().mockResolvedValue(null) } },
      { provide: STOMP_CLIENT_FACTORY, useValue: (value: StompConfig) => {
        configuration = value
        return client
      } },
    ] })
    const received: unknown[] = []

    TestBed.inject(ConversationLiveUpdates).watch('conversation-1').subscribe({
      next: value => received.push(value),
      complete: () => received.push('complete'),
    })
    await configuration.beforeConnect?.(client)

    expect(received).toEqual([{ type: 'unauthenticated' }, 'complete'])
    expect(client.deactivate).toHaveBeenCalledOnce()
    expect(client.connectHeaders).toBeUndefined()
  })

  it('keeps the authenticated Supabase session when a WebSocket temporarily closes', async () => {
    const client = fakeClient()
    const authenticatedSession = { id: 'profile-1', email: 'person@example.test' }
    const auth = {
      session: signal(authenticatedSession),
      getAccessToken: vi.fn().mockResolvedValue('current-session-token'),
    }
    let configuration!: StompConfig
    TestBed.configureTestingModule({ providers: [
      { provide: SupabaseAuthGateway, useValue: auth },
      { provide: STOMP_CLIENT_FACTORY, useValue: (value: StompConfig) => {
        configuration = value
        return client
      } },
    ] })
    const received: unknown[] = []

    const subscription = TestBed.inject(ConversationLiveUpdates)
      .watch('conversation-1')
      .subscribe(value => received.push(value))
    await configuration.beforeConnect?.(client)
    configuration.onWebSocketClose?.({ code: 1006 } as CloseEvent)

    expect(auth.session()).toBe(authenticatedSession)
    expect(received.at(-1)).toEqual({ type: 'reconnecting' })

    subscription.unsubscribe()
  })
})

function fakeClient() {
  return {
    activate: vi.fn(),
    deactivate: vi.fn().mockResolvedValue(undefined),
    subscribe: vi.fn().mockReturnValue({ unsubscribe: vi.fn() }),
    forceDisconnect: vi.fn(),
    connectHeaders: undefined as Record<string, string> | undefined,
  } as unknown as Client & {
    activate: ReturnType<typeof vi.fn>
    deactivate: ReturnType<typeof vi.fn>
    subscribe: ReturnType<typeof vi.fn>
    forceDisconnect: ReturnType<typeof vi.fn>
    connectHeaders: Record<string, string> | undefined
  }
}
