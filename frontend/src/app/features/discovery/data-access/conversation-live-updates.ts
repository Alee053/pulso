import { Client, ReconnectionTimeMode, type IMessage, type StompConfig } from '@stomp/stompjs'
import { inject, Injectable, InjectionToken } from '@angular/core'
import { Observable } from 'rxjs'
import { SupabaseAuthGateway } from '../../../core/auth/supabase-auth.gateway'
import { appConfig } from '../../../core/config/app-config'
import type { ConversationMessage } from '../domain/communication'
import { conversationWebSocketUrl } from './conversation-websocket-url'

export type ConversationLiveUpdate =
  | { type: 'connected' }
  | { type: 'reconnecting' }
  | { type: 'unauthenticated' }
  | { type: 'message'; message: ConversationMessage }

export const STOMP_CLIENT_FACTORY = new InjectionToken<(configuration: StompConfig) => Client>(
  'PULSO_STOMP_CLIENT_FACTORY',
  { providedIn: 'root', factory: () => configuration => new Client(configuration) },
)

@Injectable({ providedIn: 'root' })
export class ConversationLiveUpdates {
  private readonly auth = inject(SupabaseAuthGateway)
  private readonly createClient = inject(STOMP_CLIENT_FACTORY)

  watch(conversationId: string): Observable<ConversationLiveUpdate> {
    return new Observable(observer => {
      let active = true
      let client: Client

      const configuration: StompConfig = {
        brokerURL: conversationWebSocketUrl(appConfig.apiBaseUrl),
        reconnectDelay: 1_000,
        reconnectTimeMode: ReconnectionTimeMode.EXPONENTIAL,
        maxReconnectDelay: 30_000,
        connectionTimeout: 10_000,
        heartbeatIncoming: 10_000,
        heartbeatOutgoing: 10_000,
        debug: () => undefined,
        beforeConnect: async connectedClient => {
          const accessToken = await this.auth.getAccessToken()
          if (!active) return
          if (!accessToken) {
            observer.next({ type: 'unauthenticated' })
            observer.complete()
            return
          }
          connectedClient.connectHeaders = { Authorization: `Bearer ${accessToken}` }
        },
        onConnect: () => {
          if (!active) return
          client.subscribe(`/user/queue/conversations/${conversationId}`, frame => {
            const message = parseConversationMessage(frame, conversationId)
            if (message) observer.next({ type: 'message', message })
          })
          observer.next({ type: 'connected' })
        },
        onStompError: () => {
          if (!active) return
          observer.next({ type: 'reconnecting' })
          client.forceDisconnect()
        },
        onWebSocketClose: () => {
          if (active) observer.next({ type: 'reconnecting' })
        },
        onWebSocketError: () => {
          if (active) observer.next({ type: 'reconnecting' })
        },
      }

      client = this.createClient(configuration)
      client.activate()

      return () => {
        active = false
        void client.deactivate()
      }
    })
  }
}

function parseConversationMessage(frame: IMessage, expectedConversationId: string): ConversationMessage | null {
  try {
    const value: unknown = JSON.parse(frame.body)
    if (!value || typeof value !== 'object') return null
    const message = value as Record<string, unknown>
    if (message['conversationId'] !== expectedConversationId
      || typeof message['id'] !== 'string'
      || typeof message['senderProfileId'] !== 'string'
      || !['SENT', 'EDITED', 'DELETED'].includes(String(message['status']))
      || (message['body'] !== null && typeof message['body'] !== 'string')
      || typeof message['createdAt'] !== 'string'
      || !Number.isFinite(Date.parse(message['createdAt']))) {
      return null
    }

    return {
      id: message['id'],
      conversationId: expectedConversationId,
      senderProfileId: message['senderProfileId'],
      status: message['status'] as ConversationMessage['status'],
      body: message['body'],
      createdAt: message['createdAt'],
    }
  } catch {
    return null
  }
}
