package com.pulso.backend.messaging.infrastructure;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import java.io.IOException;
import java.time.Instant;
import java.util.UUID;

import org.junit.jupiter.api.Test;
import org.springframework.web.socket.CloseStatus;
import org.springframework.web.socket.WebSocketSession;

class WebSocketSessionRegistryTest {

    @Test
    void closesAnExpiredTransportAndRevokesItsAuthentication() throws IOException {
        WebSocketSessionRegistry registry = new WebSocketSessionRegistry();
        WebSocketSession socket = mock(WebSocketSession.class);
        when(socket.getId()).thenReturn("expired-session");
        when(socket.isOpen()).thenReturn(true);
        registry.registerSocket(socket);
        registry.authorize("expired-session", UUID.randomUUID(), Instant.now().minusSeconds(1));

        registry.closeExpiredSessions();

        verify(socket).close(CloseStatus.POLICY_VIOLATION);
        assertThat(registry.hasAuthorization("expired-session")).isFalse();
    }
}
