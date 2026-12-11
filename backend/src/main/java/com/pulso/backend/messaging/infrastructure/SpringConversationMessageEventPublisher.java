package com.pulso.backend.messaging.infrastructure;

import org.springframework.context.ApplicationEventPublisher;
import org.springframework.stereotype.Component;

import com.pulso.backend.messaging.application.ConversationMessageEventPublisher;
import com.pulso.backend.messaging.domain.Message;

@Component
public class SpringConversationMessageEventPublisher implements ConversationMessageEventPublisher {

    private final ApplicationEventPublisher events;

    public SpringConversationMessageEventPublisher(ApplicationEventPublisher events) {
        this.events = events;
    }

    @Override
    public void messagePersisted(Message message) {
        events.publishEvent(new ConversationMessagePersisted(message));
    }
}
