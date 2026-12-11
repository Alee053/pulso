package com.pulso.backend.messaging.application;

import java.util.ArrayList;
import java.util.List;

import com.pulso.backend.messaging.domain.Message;

final class RecordingConversationMessageEventPublisher implements ConversationMessageEventPublisher {

    final List<Message> messages = new ArrayList<>();

    @Override
    public void messagePersisted(Message message) {
        messages.add(message);
    }
}
