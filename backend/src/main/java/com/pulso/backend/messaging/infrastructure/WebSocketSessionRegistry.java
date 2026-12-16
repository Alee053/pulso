package com.pulso.backend.messaging.infrastructure;

import java.io.IOException;
import java.time.Instant;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ConcurrentMap;

import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;
import org.springframework.web.socket.CloseStatus;
import org.springframework.web.socket.WebSocketSession;

/** Tracks only the authenticated profile and expiry needed to bound WebSocket access. */
@Component
public class WebSocketSessionRegistry {

    private final ConcurrentMap<String, SessionAuthorization> authorizations = new ConcurrentHashMap<>();
    private final ConcurrentMap<String, WebSocketSession> sockets = new ConcurrentHashMap<>();

    public boolean hasAuthorization(String sessionId) {
        return sessionId != null && authorizations.containsKey(sessionId);
    }

    public void authorize(String sessionId, UUID profileId, Instant expiresAt) {
        if (sessionId == null || profileId == null || expiresAt == null) {
            throw new IllegalArgumentException("A session, profile and token expiry are required.");
        }
        authorizations.put(sessionId, new SessionAuthorization(profileId, expiresAt));
    }

    public void registerSocket(WebSocketSession session) {
        sockets.put(session.getId(), session);
    }

    public boolean isAuthorized(String sessionId, UUID profileId) {
        if (sessionId == null || profileId == null) {
            return false;
        }
        SessionAuthorization authorization = authorizations.get(sessionId);
        if (authorization == null || !authorization.profileId().equals(profileId)) {
            return false;
        }
        return isAuthorized(sessionId, authorization);
    }

    public boolean isAuthorized(String sessionId) {
        if (sessionId == null) {
            return false;
        }
        return isAuthorized(sessionId, authorizations.get(sessionId));
    }

    private boolean isAuthorized(String sessionId, SessionAuthorization authorization) {
        if (authorization == null) {
            return false;
        }
        if (authorization.expiresAt().isAfter(Instant.now())) {
            return true;
        }
        closeSession(sessionId);
        return false;
    }

    public void remove(String sessionId) {
        authorizations.remove(sessionId);
        sockets.remove(sessionId);
    }

    @Scheduled(fixedDelay = 1000)
    public void closeExpiredSessions() {
        Instant now = Instant.now();
        authorizations.forEach((sessionId, authorization) -> {
            if (!authorization.expiresAt().isAfter(now)) {
                closeSession(sessionId);
            }
        });
    }

    private void closeSession(String sessionId) {
        WebSocketSession session = sockets.get(sessionId);
        if (session != null && session.isOpen()) {
            try {
                session.close(CloseStatus.POLICY_VIOLATION);
            } catch (IOException ignored) {
                // The session is revoked locally even when the peer has already disconnected.
            }
        }
        remove(sessionId);
    }

    private record SessionAuthorization(UUID profileId, Instant expiresAt) {
    }
}
