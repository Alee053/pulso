package com.pulso.backend.messaging.infrastructure;

import java.time.Instant;
import java.util.UUID;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

import org.springframework.messaging.Message;
import org.springframework.messaging.MessageChannel;
import org.springframework.messaging.simp.stomp.StompCommand;
import org.springframework.messaging.simp.stomp.StompHeaderAccessor;
import org.springframework.messaging.support.ChannelInterceptor;
import org.springframework.messaging.support.MessageBuilder;
import org.springframework.messaging.support.MessageHeaderAccessor;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.security.oauth2.jwt.JwtDecoder;
import org.springframework.security.oauth2.jwt.JwtException;
import org.springframework.security.oauth2.server.resource.authentication.JwtAuthenticationToken;
import org.springframework.stereotype.Component;

import com.pulso.backend.messaging.application.ConversationLiveAccess;

@Component
public class StompAuthenticationChannelInterceptor implements ChannelInterceptor {

    private static final Pattern BEARER_TOKEN = Pattern.compile("(?i)^Bearer\\s+([^\\s]+)$");
    private static final Pattern CONVERSATION_DESTINATION = Pattern.compile(
            "^/user/queue/conversations/([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12})$");
    private static final String DENIED = "WebSocket messaging destination is not authorized.";

    private final JwtDecoder jwtDecoder;
    private final ConversationLiveAccess liveAccess;
    private final WebSocketSessionRegistry sessions;

    public StompAuthenticationChannelInterceptor(
            JwtDecoder jwtDecoder,
            ConversationLiveAccess liveAccess,
            WebSocketSessionRegistry sessions) {
        this.jwtDecoder = jwtDecoder;
        this.liveAccess = liveAccess;
        this.sessions = sessions;
    }

    @Override
    public Message<?> preSend(Message<?> message, MessageChannel channel) {
        StompHeaderAccessor accessor = MessageHeaderAccessor.getAccessor(message, StompHeaderAccessor.class);
        if (accessor == null || !accessor.isMutable()) {
            accessor = StompHeaderAccessor.wrap(message);
        }
        if (accessor == null) {
            throw new AccessDeniedException(DENIED);
        }

        String sessionId = accessor.getSessionId();
        // STOMP heartbeats have no command or destination; accept them only for a live JWT session.
        if (accessor.isHeartbeat()) {
            if (sessions.isAuthorized(sessionId)) {
                return message;
            }
            throw new AccessDeniedException(DENIED);
        }

        StompCommand command = accessor.getCommand();
        if (command == null) {
            throw new AccessDeniedException(DENIED);
        }
        if (command == StompCommand.CONNECT || command == StompCommand.STOMP) {
            authenticate(accessor, sessionId);
            accessor.setLeaveMutable(true);
            return MessageBuilder.createMessage(message.getPayload(), accessor.getMessageHeaders());
        }
        if (command == StompCommand.DISCONNECT) {
            sessions.remove(sessionId);
            return message;
        }

        UUID profileId = authenticatedProfile(accessor, sessionId);
        if (command == StompCommand.SUBSCRIBE) {
            authorizeSubscription(accessor, profileId);
            return message;
        }
        if (command == StompCommand.UNSUBSCRIBE) {
            return message;
        }

        throw new AccessDeniedException(DENIED);
    }

    private void authenticate(StompHeaderAccessor accessor, String sessionId) {
        if (sessions.hasAuthorization(sessionId)) {
            throw new AccessDeniedException(DENIED);
        }
        String header = accessor.getFirstNativeHeader("Authorization");
        Matcher matcher = header == null ? null : BEARER_TOKEN.matcher(header);
        if (matcher == null || !matcher.matches()) {
            throw new AccessDeniedException(DENIED);
        }

        try {
            Jwt jwt = jwtDecoder.decode(matcher.group(1));
            UUID profileId = profileId(jwt.getSubject());
            Instant expiresAt = jwt.getExpiresAt();
            if (expiresAt == null || !expiresAt.isAfter(Instant.now())) {
                throw new AccessDeniedException(DENIED);
            }
            JwtAuthenticationToken authentication = new JwtAuthenticationToken(jwt);
            accessor.setUser(authentication);
            sessions.authorize(sessionId, profileId, expiresAt);
        } catch (JwtException | IllegalArgumentException exception) {
            throw new AccessDeniedException(DENIED);
        }
    }

    private UUID authenticatedProfile(StompHeaderAccessor accessor, String sessionId) {
        if (!(accessor.getUser() instanceof JwtAuthenticationToken authentication)) {
            throw new AccessDeniedException(DENIED);
        }
        UUID profileId;
        try {
            profileId = profileId(authentication.getName());
        } catch (IllegalArgumentException exception) {
            throw new AccessDeniedException(DENIED);
        }
        if (!sessions.isAuthorized(sessionId, profileId)) {
            throw new AccessDeniedException(DENIED);
        }
        return profileId;
    }

    private void authorizeSubscription(StompHeaderAccessor accessor, UUID profileId) {
        String destination = accessor.getDestination();
        Matcher matcher = destination == null ? null : CONVERSATION_DESTINATION.matcher(destination);
        if (matcher == null || !matcher.matches()) {
            throw new AccessDeniedException(DENIED);
        }
        UUID conversationId = UUID.fromString(matcher.group(1));
        if (!conversationId.toString().equalsIgnoreCase(matcher.group(1))
                || !liveAccess.canSubscribe(conversationId, profileId)) {
            throw new AccessDeniedException(DENIED);
        }
    }

    private static UUID profileId(String subject) {
        if (subject == null) {
            throw new IllegalArgumentException(DENIED);
        }
        UUID profileId = UUID.fromString(subject);
        if (!profileId.toString().equalsIgnoreCase(subject)) {
            throw new IllegalArgumentException(DENIED);
        }
        return profileId;
    }
}
