import { describe, expect, it } from 'vitest'
import { conversationWebSocketUrl } from './conversation-websocket-url'

describe('conversationWebSocketUrl', () => {
  it('uses ws locally and preserves an API path prefix', () => {
    expect(conversationWebSocketUrl('http://localhost:8080/pulso/', 'http:'))
      .toBe('ws://localhost:8080/pulso/ws')
  })

  it('uses wss for HTTPS APIs and pages', () => {
    expect(conversationWebSocketUrl('https://api.pulso.example/pulso', 'https:'))
      .toBe('wss://api.pulso.example/pulso/ws')
    expect(conversationWebSocketUrl('http://api.pulso.example', 'https:'))
      .toBe('wss://api.pulso.example/ws')
  })
})
