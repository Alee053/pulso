package com.pulso.backend.messaging.application;

import com.pulso.backend.messaging.domain.Message;

/** Publishes a message event that adapters deliver only after the write commits. */
public interface ConversationMessageEventPublisher {

    void messagePersisted(Message message);
}
