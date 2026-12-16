package com.pulso.backend.messaging.infrastructure;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

import java.time.Instant;
import java.security.Principal;
import java.util.List;
import java.util.UUID;

import org.junit.jupiter.api.Test;
import org.springframework.messaging.Message;
import org.springframework.messaging.support.MessageBuilder;
import org.springframework.messaging.simp.stomp.StompCommand;
import org.springframework.messaging.simp.stomp.StompHeaderAccessor;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.security.oauth2.jwt.JwtDecoder;
import org.springframework.security.oauth2.jwt.JwtException;

import com.pulso.backend.messaging.application.ConversationLiveAccess;

class StompAuthenticationChannelInterceptorTest {

    private static final String SESSION_ID = "websocket-session";
    private static final UUID PROFILE_ID = UUID.fromString("aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa");
    private static final UUID OTHER_PROFILE_ID = UUID.fromString("bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb");
    private static final UUID CONVERSATION_ID = UUID.fromString("28444444-4444-4444-8444-444444444444");

    private final JwtDecoder decoder = mock(JwtDecoder.class);
    private final ConversationLiveAccess liveAccess = mock(ConversationLiveAccess.class);
    private final WebSocketSessionRegistry sessions = new WebSocketSessionRegistry();
    private final StompAuthenticationChannelInterceptor interceptor =
            new StompAuthenticationChannelInterceptor(decoder, liveAccess, sessions);

    @Test
    void authenticatesConnectWithTheSharedJwtDecoderAndStoresOnlyItsIdentityAndExpiry() {
        when(decoder.decode("valid-token")).thenReturn(jwt(PROFILE_ID, Instant.now().plusSeconds(60)));
        Message<?> connected = interceptor.preSend(connect("valid-token"), null);
        Principal principal = connectedPrincipal(connected);

        assertThat(principal.getName()).isEqualTo(PROFILE_ID.toString());
        StompHeaderAccessor subscribe = subscribe(SESSION_ID, principal,
                "/user/queue/conversations/" + CONVERSATION_ID);
        when(liveAccess.canSubscribe(CONVERSATION_ID, PROFILE_ID)).thenReturn(true);
        assertThat(interceptor.preSend(frame(subscribe), null)).isNotNull();
        verify(decoder).decode("valid-token");
        verify(liveAccess).canSubscribe(CONVERSATION_ID, PROFILE_ID);
    }

    @Test
    void acceptsHeartbeatsOnlyForAnAuthenticatedUnexpiredSession() {
        when(decoder.decode("valid-token")).thenReturn(jwt(PROFILE_ID, Instant.now().plusSeconds(60)));
        interceptor.preSend(connect("valid-token"), null);

        assertThat(interceptor.preSend(heartbeat(), null)).isNotNull();
        verify(decoder).decode("valid-token");

        WebSocketSessionRegistry unauthenticatedSessions = new WebSocketSessionRegistry();
        StompAuthenticationChannelInterceptor unauthenticatedInterceptor =
                new StompAuthenticationChannelInterceptor(decoder, liveAccess, unauthenticatedSessions);
        assertThatThrownBy(() -> unauthenticatedInterceptor.preSend(heartbeat(), null))
                .isInstanceOf(AccessDeniedException.class);
    }

    @Test
    void rejectsHeartbeatsAfterTheAuthenticatedTokenExpires() throws InterruptedException {
        when(decoder.decode("short-lived-token"))
                .thenReturn(jwt(PROFILE_ID, Instant.now().plusMillis(25)));
        interceptor.preSend(connect("short-lived-token"), null);

        Thread.sleep(35);

        assertThatThrownBy(() -> interceptor.preSend(heartbeat(), null))
                .isInstanceOf(AccessDeniedException.class);
    }

    @Test
    void rejectsMissingMalformedInvalidExpiredAndIdentitylessTokens() {
        assertThatThrownBy(() -> interceptor.preSend(connect(null), null))
                .isInstanceOf(AccessDeniedException.class);
        verifyNoInteractions(decoder);

        when(decoder.decode("invalid-token")).thenThrow(new JwtException("invalid"));
        assertThatThrownBy(() -> interceptor.preSend(connect("invalid-token"), null))
                .isInstanceOf(AccessDeniedException.class);

        when(decoder.decode("expired-token"))
                .thenReturn(jwt(PROFILE_ID, Instant.now().minusSeconds(1)));
        assertThatThrownBy(() -> interceptor.preSend(connect("expired-token"), null))
                .isInstanceOf(AccessDeniedException.class);

        when(decoder.decode("no-subject"))
                .thenReturn(Jwt.withTokenValue("no-subject")
                        .header("alg", "HS256")
                        .issuedAt(Instant.now().minusSeconds(120))
                        .expiresAt(Instant.now().minusSeconds(60))
                        .build());
        assertThatThrownBy(() -> interceptor.preSend(connect("no-subject"), null))
                .isInstanceOf(AccessDeniedException.class);
    }

    @Test
    void requiresAnAuthorizedPrivateConversationDestinationAndRejectsClientPublishes() {
        when(decoder.decode("valid-token")).thenReturn(jwt(PROFILE_ID, Instant.now().plusSeconds(60)));
        Principal principal = connectedPrincipal(interceptor.preSend(connect("valid-token"), null));

        when(liveAccess.canSubscribe(CONVERSATION_ID, PROFILE_ID)).thenReturn(false);
        assertThatThrownBy(() -> interceptor.preSend(frame(subscribe(
                SESSION_ID,
                principal,
                "/user/queue/conversations/" + CONVERSATION_ID)), null))
                .isInstanceOf(AccessDeniedException.class);

        assertThatThrownBy(() -> interceptor.preSend(frame(subscribe(
                SESSION_ID,
                principal,
                "/topic/conversations/" + CONVERSATION_ID)), null))
                .isInstanceOf(AccessDeniedException.class);

        StompHeaderAccessor send = StompHeaderAccessor.create(StompCommand.SEND);
        send.setSessionId(SESSION_ID);
        send.setUser(principal);
        send.setDestination("/user/queue/conversations/" + CONVERSATION_ID);
        assertThatThrownBy(() -> interceptor.preSend(frame(send), null))
                .isInstanceOf(AccessDeniedException.class);
        verify(liveAccess).canSubscribe(CONVERSATION_ID, PROFILE_ID);
    }

    @Test
    void rejectsAChangedPrincipalOrExpiredSessionAfterConnect() throws InterruptedException {
        Instant expiresAt = Instant.now().plusMillis(25);
        when(decoder.decode("short-lived-token")).thenReturn(jwt(PROFILE_ID, expiresAt));
        Principal principal = connectedPrincipal(interceptor.preSend(connect("short-lived-token"), null));

        StompHeaderAccessor forged = subscribe(SESSION_ID, principal,
                "/user/queue/conversations/" + CONVERSATION_ID);
        forged.setUser(new org.springframework.security.authentication.UsernamePasswordAuthenticationToken(
                OTHER_PROFILE_ID.toString(), null, List.of()));
        assertThatThrownBy(() -> interceptor.preSend(frame(forged), null))
                .isInstanceOf(AccessDeniedException.class);

        Thread.sleep(35);
        StompHeaderAccessor expired = subscribe(SESSION_ID, principal,
                "/user/queue/conversations/" + CONVERSATION_ID);
        assertThatThrownBy(() -> interceptor.preSend(frame(expired), null))
                .isInstanceOf(AccessDeniedException.class);
    }

    private static Jwt jwt(UUID profileId, Instant expiresAt) {
        return Jwt.withTokenValue("validated-token")
                .header("alg", "HS256")
                .subject(profileId.toString())
                .issuedAt(expiresAt.minusSeconds(60))
                .expiresAt(expiresAt)
                .audience(List.of("authenticated"))
                .claim("role", "authenticated")
                .build();
    }

    private Message<byte[]> connect(String token) {
        StompHeaderAccessor accessor = StompHeaderAccessor.create(StompCommand.CONNECT);
        accessor.setSessionId(SESSION_ID);
        if (token != null) {
            accessor.setNativeHeader("Authorization", "Bearer " + token);
        }
        return frame(accessor);
    }

    private static Message<byte[]> heartbeat() {
        StompHeaderAccessor accessor = StompHeaderAccessor.createForHeartbeat();
        accessor.setSessionId(SESSION_ID);
        return frame(accessor);
    }

    private static Principal connectedPrincipal(Message<?> connected) {
        return StompHeaderAccessor.wrap(connected).getUser();
    }

    private static StompHeaderAccessor subscribe(String sessionId, Principal principal, String destination) {
        StompHeaderAccessor accessor = StompHeaderAccessor.create(StompCommand.SUBSCRIBE);
        accessor.setSessionId(sessionId);
        accessor.setUser(principal);
        accessor.setDestination(destination);
        accessor.setSubscriptionId("test-subscription");
        return accessor;
    }

    private static Message<byte[]> frame(StompHeaderAccessor accessor) {
        accessor.setLeaveMutable(true);
        return MessageBuilder.createMessage(new byte[0], accessor.getMessageHeaders());
    }
}
