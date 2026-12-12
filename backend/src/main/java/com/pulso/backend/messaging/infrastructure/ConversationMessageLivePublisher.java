package com.pulso.backend.messaging.infrastructure;

import java.util.Map;
import java.util.UUID;

import org.springframework.dao.DataAccessException;
import org.springframework.messaging.MessagingException;
import org.springframework.messaging.simp.SimpMessagingTemplate;
import org.springframework.stereotype.Component;
import org.springframework.transaction.event.TransactionPhase;
import org.springframework.transaction.event.TransactionalEventListener;

import com.pulso.backend.messaging.api.MessageResponse;
import com.pulso.backend.messaging.application.ConversationLiveAccess;
import com.pulso.backend.ops.logging.ApplicationLogger;
import com.pulso.backend.ops.logging.LogContext;

@Component
public class ConversationMessageLivePublisher {

    private final ConversationLiveAccess liveAccess;
    private final SimpMessagingTemplate messaging;

    public ConversationMessageLivePublisher(
            ConversationLiveAccess liveAccess,
            SimpMessagingTemplate messaging) {
        this.liveAccess = liveAccess;
        this.messaging = messaging;
    }

    @TransactionalEventListener(phase = TransactionPhase.AFTER_COMMIT)
    public void publish(ConversationMessagePersisted event) {
        UUID conversationId = event.message().conversationId();
        for (UUID recipientId : authorizedRecipients(conversationId, event.message().id())) {
            try {
                messaging.convertAndSendToUser(
                        recipientId.toString(),
                        "/queue/conversations/" + conversationId,
                        MessageResponse.from(event.message()));
            } catch (MessagingException exception) {
                ApplicationLogger.error(
                        new LogContext("messaging", "publishLiveMessage", null, null),
                        "A committed message could not be delivered over WebSocket",
                        Map.of(
                                "conversationId", conversationId,
                                "messageId", event.message().id()),
                        exception);
            }
        }
    }

    private java.util.List<UUID> authorizedRecipients(UUID conversationId, UUID messageId) {
        try {
            return liveAccess.findAuthorizedRecipients(conversationId);
        } catch (DataAccessException exception) {
            ApplicationLogger.error(
                    new LogContext("messaging", "resolveLiveMessageRecipients", null, null),
                    "A committed message could not resolve its current recipients",
                    Map.of("conversationId", conversationId, "messageId", messageId),
                    exception);
            return java.util.List.of();
        }
    }
}
