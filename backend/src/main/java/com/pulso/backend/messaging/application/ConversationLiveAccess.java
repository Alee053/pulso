package com.pulso.backend.messaging.application;

import java.util.List;
import java.util.UUID;

/** Persisted access policy for subscribing to and receiving live conversation events. */
public interface ConversationLiveAccess {

    boolean canSubscribe(UUID conversationId, UUID profileId);

    List<UUID> findAuthorizedRecipients(UUID conversationId);
}
