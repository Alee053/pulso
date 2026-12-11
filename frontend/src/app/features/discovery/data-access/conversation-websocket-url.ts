export function conversationWebSocketUrl(apiBaseUrl: string, pageProtocol = currentPageProtocol()): string {
  const endpoint = new URL(apiBaseUrl)
  const path = endpoint.pathname.replace(/\/+$/, '')
  endpoint.pathname = `${path}/ws`
  endpoint.search = ''
  endpoint.hash = ''
  endpoint.protocol = endpoint.protocol === 'https:' || pageProtocol === 'https:' ? 'wss:' : 'ws:'
  return endpoint.toString()
}

function currentPageProtocol(): string {
  return typeof window === 'undefined' ? '' : window.location.protocol
}
