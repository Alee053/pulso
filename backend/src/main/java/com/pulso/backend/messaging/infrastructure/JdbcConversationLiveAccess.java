package com.pulso.backend.messaging.infrastructure;

import java.util.List;
import java.util.UUID;

import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

import com.pulso.backend.messaging.application.ConversationLiveAccess;

@Repository
public class JdbcConversationLiveAccess implements ConversationLiveAccess {

    private final JdbcClient jdbcClient;

    public JdbcConversationLiveAccess(JdbcClient jdbcClient) {
        this.jdbcClient = jdbcClient;
    }

    @Override
    public boolean canSubscribe(UUID conversationId, UUID profileId) {
        return jdbcClient.sql("""
                select exists (
                    select 1
                    from public.conversations c
                    join public.conversation_participants actor
                      on actor.conversation_id = c.id
                    join public.profiles actor_profile
                      on actor_profile.id = actor.profile_id
                    where c.id = :conversationId
                      and c.status = 'ACTIVE'
                      and actor.profile_id = :profileId
                      and actor.left_at is null
                      and actor_profile.account_status = 'ACTIVE'
                      and actor_profile.deleted_at is null
                      and not exists (
                          select 1
                          from public.conversation_participants other
                          join public.profile_blocks block
                            on (block.blocker_profile_id = actor.profile_id
                                and block.blocked_profile_id = other.profile_id)
                            or (block.blocker_profile_id = other.profile_id
                                and block.blocked_profile_id = actor.profile_id)
                          where other.conversation_id = c.id
                            and other.profile_id <> actor.profile_id
                            and other.left_at is null
                      )
                )
                """)
                .param("conversationId", conversationId)
                .param("profileId", profileId)
                .query(Boolean.class)
                .single();
    }

    @Override
    public List<UUID> findAuthorizedRecipients(UUID conversationId) {
        return jdbcClient.sql("""
                select participant.profile_id
                from public.conversations c
                join public.conversation_participants participant
                  on participant.conversation_id = c.id
                join public.profiles participant_profile
                  on participant_profile.id = participant.profile_id
                where c.id = :conversationId
                  and c.status = 'ACTIVE'
                  and participant.left_at is null
                  and participant_profile.account_status = 'ACTIVE'
                  and participant_profile.deleted_at is null
                  and not exists (
                      select 1
                      from public.conversation_participants other
                      join public.profile_blocks block
                        on (block.blocker_profile_id = participant.profile_id
                            and block.blocked_profile_id = other.profile_id)
                        or (block.blocker_profile_id = other.profile_id
                            and block.blocked_profile_id = participant.profile_id)
                      where other.conversation_id = c.id
                        and other.profile_id <> participant.profile_id
                        and other.left_at is null
                  )
                order by participant.profile_id
                """)
                .param("conversationId", conversationId)
                .query(UUID.class)
                .list();
    }
}
