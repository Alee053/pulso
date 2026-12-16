package com.pulso.backend.messaging.infrastructure;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.io.IOException;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.net.http.WebSocket;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.sql.Connection;
import java.sql.SQLException;
import java.sql.Statement;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.BlockingQueue;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.Executors;
import java.util.concurrent.LinkedBlockingQueue;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.function.Predicate;

import javax.sql.DataSource;

import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Import;
import org.springframework.context.annotation.Primary;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.messaging.simp.user.SimpUserRegistry;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;
import org.testcontainers.postgresql.PostgreSQLContainer;

import com.nimbusds.jose.JWSAlgorithm;
import com.nimbusds.jose.JWSHeader;
import com.nimbusds.jose.crypto.MACSigner;
import com.nimbusds.jwt.JWTClaimsSet;
import com.nimbusds.jwt.SignedJWT;
import com.pulso.backend.messaging.application.SendTextMessage;
import com.pulso.backend.notification.application.NotificationPublisher;
import com.pulso.backend.notification.application.RecordingNotificationPublisher;

@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
@Import(ConversationWebSocketIntegrationTest.TestBeans.class)
@Testcontainers(disabledWithoutDocker = true)
class ConversationWebSocketIntegrationTest {

    private static final UUID CONVERSATION_ID = UUID.fromString("28444444-4444-4444-8444-444444444444");
    private static final UUID FIRST_ID = UUID.fromString("aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa");
    private static final UUID SECOND_ID = UUID.fromString("bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb");
    private static final UUID OUTSIDER_ID = UUID.fromString("eeeeeeee-eeee-eeee-eeee-eeeeeeeeeeee");
    private static final String JWT_ISSUER = "http://pulso-test.local/auth/v1";
    private static final byte[] JWT_SECRET =
            "pulso-local-websocket-test-secret-with-more-than-32-bytes".getBytes(StandardCharsets.UTF_8);
    private static final Path MESSAGES_MIGRATION = migrationPath();

    @Container
    private static final PostgreSQLContainer POSTGRES = new PostgreSQLContainer("postgres:17-alpine");

    @DynamicPropertySource
    static void properties(DynamicPropertyRegistry registry) {
        registry.add("spring.datasource.url", POSTGRES::getJdbcUrl);
        registry.add("spring.datasource.username", POSTGRES::getUsername);
        registry.add("spring.datasource.password", POSTGRES::getPassword);
        registry.add("server.port", () -> "0");
        registry.add("pulso.security.supabase.issuer", () -> JWT_ISSUER);
        registry.add("pulso.security.supabase.jwk-set-uri", () -> "");
        registry.add("pulso.security.supabase.secret", () -> new String(JWT_SECRET, StandardCharsets.UTF_8));
        registry.add("pulso.security.supabase.audience", () -> "authenticated");
        registry.add("pulso.cors.allowed-origins", () -> "http://localhost:4200");
    }

    @LocalServerPort
    private int port;

    @Autowired
    private DataSource dataSource;

    @Autowired
    private JdbcClient jdbc;

    @Autowired
    private PlatformTransactionManager transactionManager;

    @Autowired
    private SendTextMessage sendTextMessage;

    @Autowired
    private SimpUserRegistry users;

    private final List<StompClient> clients = new ArrayList<>();

    @BeforeEach
    void setUp() throws Exception {
        jdbc.sql("""
                drop table if exists public.messages,
                    public.profile_blocks,
                    public.conversation_participants,
                    public.conversations,
                    public.profiles cascade
                """).update();
        jdbc.sql("drop function if exists public.validate_message_sender() cascade").update();
        jdbc.sql("drop function if exists public.protect_message_identity() cascade").update();
        jdbc.sql("""
                create table public.profiles (
                  id uuid primary key,
                  account_status text not null default 'ACTIVE',
                  deleted_at timestamptz
                )
                """).update();
        jdbc.sql("""
                create table public.conversations (
                  id uuid primary key,
                  status text not null,
                  last_message_at timestamptz
                )
                """).update();
        jdbc.sql("""
                create table public.conversation_participants (
                  conversation_id uuid not null references public.conversations (id),
                  profile_id uuid not null references public.profiles (id),
                  left_at timestamptz,
                  primary key (conversation_id, profile_id)
                )
                """).update();
        jdbc.sql("""
                create table public.profile_blocks (
                  blocker_profile_id uuid not null references public.profiles (id),
                  blocked_profile_id uuid not null references public.profiles (id),
                  primary key (blocker_profile_id, blocked_profile_id)
                )
                """).update();
        applyMessagesMigration();
        jdbc.sql("insert into public.profiles (id) values (:first), (:second), (:outsider)")
                .param("first", FIRST_ID)
                .param("second", SECOND_ID)
                .param("outsider", OUTSIDER_ID)
                .update();
        jdbc.sql("insert into public.conversations (id, status) values (:id, 'ACTIVE')")
                .param("id", CONVERSATION_ID)
                .update();
        jdbc.sql("""
                insert into public.conversation_participants (conversation_id, profile_id)
                values (:conversationId, :first), (:conversationId, :second)
                """)
                .param("conversationId", CONVERSATION_ID)
                .param("first", FIRST_ID)
                .param("second", SECOND_ID)
                .update();
    }

    @AfterEach
    void closeSockets() throws Exception {
        for (StompClient client : clients) {
            client.close();
        }
        clients.clear();
    }

    @Test
    void persistsAndDeliversMessagesToBothParticipantsWithoutLeakingToAnOutsider() throws Exception {
        StompClient first = connect(FIRST_ID);
        StompClient second = connect(SECOND_ID);
        StompClient outsider = connect(OUTSIDER_ID);
        first.subscribe(CONVERSATION_ID);
        second.subscribe(CONVERSATION_ID);
        outsider.subscribe(CONVERSATION_ID);
        awaitSubscriptions(FIRST_ID, SECOND_ID);

        String firstBody = "message-from-first-session";
        String firstResponse = sendRest(FIRST_ID, firstBody);
        String firstMessageId = jsonField(firstResponse, "id");
        assertThat(firstMessageId).isNotBlank();
        assertThat(jdbc.sql("select count(*) from public.messages where id = cast(:id as uuid)")
                .param("id", firstMessageId)
                .query(Long.class)
                .single()).isEqualTo(1);
        assertThat(first.awaitMessage(firstBody)).contains("\"id\":\"" + firstMessageId + "\"");
        assertThat(second.awaitMessage(firstBody)).contains("\"id\":\"" + firstMessageId + "\"");
        assertThat(outsider.hasNoMessage(firstBody, Duration.ofMillis(250))).isTrue();
        assertThat(first.hasNoMessage(firstBody, Duration.ofMillis(250))).isTrue();
        assertThat(second.hasNoMessage(firstBody, Duration.ofMillis(250))).isTrue();

        String secondBody = "reply-from-second-session";
        String secondResponse = sendRest(SECOND_ID, secondBody);
        String secondMessageId = jsonField(secondResponse, "id");
        assertThat(first.awaitMessage(secondBody)).contains("\"id\":\"" + secondMessageId + "\"");
        assertThat(second.awaitMessage(secondBody)).contains("\"id\":\"" + secondMessageId + "\"");
        assertThat(jdbc.sql("select count(*) from public.messages")
                .query(Long.class)
                .single()).isEqualTo(2);
    }

    @Test
    void keepsAnAuthenticatedConversationConnectedAcrossStompHeartbeats() throws Exception {
        StompClient first = connect(FIRST_ID);
        first.subscribe(CONVERSATION_ID);
        awaitSubscriptions(FIRST_ID);

        assertThat(first.awaitSentHeartbeats(2, Duration.ofSeconds(15))).isTrue();
        assertThat(first.isOpen()).isTrue();

        String body = "message-after-stomp-heartbeat";
        String response = sendRest(FIRST_ID, body);
        String messageId = jsonField(response, "id");
        assertThat(first.awaitMessage(body)).contains("\"id\":\"" + messageId + "\"");
        assertThat(first.isOpen()).isTrue();
    }

    @Test
    void doesNotPublishAMessageThatWasRolledBack() throws Exception {
        StompClient recipient = connect(SECOND_ID);
        recipient.subscribe(CONVERSATION_ID);
        awaitSubscriptions(SECOND_ID);

        TransactionTemplate transaction = new TransactionTemplate(transactionManager);
        transaction.executeWithoutResult(status -> {
            sendTextMessage.execute(CONVERSATION_ID, FIRST_ID, "rolled-back-message");
            status.setRollbackOnly();
        });

        assertThat(jdbc.sql("select count(*) from public.messages")
                .query(Long.class)
                .single()).isZero();
        assertThat(recipient.hasNoMessage("rolled-back-message", Duration.ofMillis(400))).isTrue();
    }

    private StompClient connect(UUID profileId) throws Exception {
        StompClient client = new StompClient();
        clients.add(client);
        client.open(URI.create("ws://127.0.0.1:" + port + "/ws"));
        client.send("CONNECT\naccept-version:1.2\nheart-beat:10000,10000\nAuthorization:Bearer "
                + token(profileId) + "\n\n\u0000");
        assertThat(client.await(frame -> frame.startsWith("CONNECTED"))).startsWith("CONNECTED");
        client.startHeartbeats();
        return client;
    }

    private String sendRest(UUID senderId, String body) throws Exception {
        HttpRequest request = HttpRequest.newBuilder(URI.create(
                        "http://127.0.0.1:" + port + "/api/v1/conversations/" + CONVERSATION_ID + "/messages"))
                .header("Authorization", "Bearer " + token(senderId))
                .header("Content-Type", "application/json")
                .POST(HttpRequest.BodyPublishers.ofString("{\"body\":\"" + body + "\"}"))
                .build();
        HttpResponse<String> response = HttpClient.newHttpClient()
                .send(request, HttpResponse.BodyHandlers.ofString());
        assertThat(response.statusCode()).isEqualTo(201);
        return response.body();
    }

    private void awaitSubscriptions(UUID... profileIds) throws InterruptedException {
        long deadline = System.nanoTime() + Duration.ofSeconds(5).toNanos();
        while (System.nanoTime() < deadline) {
            boolean ready = true;
            for (UUID profileId : profileIds) {
                var user = users.getUser(profileId.toString());
                if (user == null || user.getSessions().stream()
                        .allMatch(session -> session.getSubscriptions().isEmpty())) {
                    ready = false;
                    break;
                }
            }
            if (ready) {
                return;
            }
            Thread.sleep(10);
        }
        String state = java.util.Arrays.stream(profileIds)
                .map(profileId -> {
                    var user = users.getUser(profileId.toString());
                    return profileId + "=" + (user == null ? "missing" : user.getSessions().stream()
                            .map(session -> session.getId() + ":" + session.getSubscriptions().size())
                            .toList());
                })
                .collect(java.util.stream.Collectors.joining(", "));
        throw new AssertionError("STOMP subscriptions were not registered in time: " + state
                + "; frames=" + clients.stream().map(StompClient::diagnostics).toList());
    }

    private static String token(UUID profileId) throws Exception {
        Instant now = Instant.now();
        JWTClaimsSet claims = new JWTClaimsSet.Builder()
                .issuer(JWT_ISSUER)
                .subject(profileId.toString())
                .audience("authenticated")
                .issueTime(java.util.Date.from(now.minusSeconds(1)))
                .expirationTime(java.util.Date.from(now.plusSeconds(300)))
                .claim("role", "authenticated")
                .build();
        SignedJWT jwt = new SignedJWT(new JWSHeader(JWSAlgorithm.HS256), claims);
        jwt.sign(new MACSigner(JWT_SECRET));
        return jwt.serialize();
    }

    private void applyMessagesMigration() throws SQLException, IOException {
        String script = Files.readString(MESSAGES_MIGRATION, StandardCharsets.UTF_8);
        try (Connection connection = dataSource.getConnection();
                Statement statement = connection.createStatement()) {
            statement.execute("""
                    do $$
                    begin
                      if not exists (select 1 from pg_roles where rolname = 'anon') then
                        create role anon nologin;
                      end if;
                      if not exists (select 1 from pg_roles where rolname = 'authenticated') then
                        create role authenticated nologin;
                      end if;
                    end
                    $$
                    """);
            statement.execute(script);
        }
    }

    private static String jsonField(String json, String field) {
        java.util.regex.Matcher matcher = java.util.regex.Pattern
                .compile("\\\"" + field + "\\\":\\\"([^\\\"]+)\\\"")
                .matcher(json);
        if (!matcher.find()) {
            throw new AssertionError("Response did not include field " + field + ".");
        }
        return matcher.group(1);
    }

    private static Path migrationPath() {
        Path root = Path.of("").toAbsolutePath();
        Path fromRoot = root.resolve("database/supabase/migrations/20261107120000_create_conversation_messages.sql");
        if (Files.exists(fromRoot)) {
            return fromRoot;
        }
        return root.resolve("../database/supabase/migrations/20261107120000_create_conversation_messages.sql")
                .normalize();
    }

    @TestConfiguration(proxyBeanMethods = false)
    static class TestBeans {

        @Bean
        @Primary
        NotificationPublisher notificationPublisher() {
            return new RecordingNotificationPublisher();
        }
    }

    private static final class StompClient implements WebSocket.Listener {

        private final BlockingQueue<String> frames = new LinkedBlockingQueue<>();
        private final StringBuilder fragments = new StringBuilder();
        private final AtomicInteger sentHeartbeats = new AtomicInteger();
        private final ScheduledExecutorService heartbeatScheduler = Executors.newSingleThreadScheduledExecutor();
        private volatile WebSocket socket;
        private volatile boolean closed;

        void open(URI uri) throws Exception {
            socket = HttpClient.newHttpClient().newWebSocketBuilder()
                    .buildAsync(uri, this)
                    .get(5, TimeUnit.SECONDS);
        }

        void send(String frame) throws Exception {
            socket.sendText(frame, true).get(5, TimeUnit.SECONDS);
        }

        void subscribe(UUID conversationId) throws Exception {
            send("SUBSCRIBE\nid:conversation-" + conversationId
                    + "\ndestination:/user/queue/conversations/" + conversationId
                    + "\nack:auto\n\n\u0000");
        }

        void startHeartbeats() {
            heartbeatScheduler.scheduleAtFixedRate(() -> {
                if (socket == null || socket.isOutputClosed() || closed) {
                    return;
                }
                try {
                    socket.sendText("\n", true).get(5, TimeUnit.SECONDS);
                    sentHeartbeats.incrementAndGet();
                } catch (Exception exception) {
                    frames.offer("CLIENT_ERROR heartbeat");
                }
            }, 5, 5, TimeUnit.SECONDS);
        }

        boolean awaitSentHeartbeats(int requiredCount, Duration timeout) throws InterruptedException {
            long deadline = System.nanoTime() + timeout.toNanos();
            while (System.nanoTime() < deadline) {
                if (sentHeartbeats.get() >= requiredCount) {
                    return true;
                }
                if (closed) {
                    return false;
                }
                Thread.sleep(25);
            }
            return sentHeartbeats.get() >= requiredCount;
        }

        boolean isOpen() {
            return socket != null && !socket.isOutputClosed() && !closed;
        }

        String await(Predicate<String> condition) throws InterruptedException {
            long deadline = System.nanoTime() + Duration.ofSeconds(5).toNanos();
            while (System.nanoTime() < deadline) {
                String frame = frames.poll(Math.max(1, deadline - System.nanoTime()), TimeUnit.NANOSECONDS);
                if (frame == null) {
                    break;
                }
                if (condition.test(frame)) {
                    return frame;
                }
            }
            throw new AssertionError("Expected STOMP frame was not received.");
        }

        String awaitMessage(String body) throws InterruptedException {
            String frame = await(candidate -> candidate.startsWith("MESSAGE")
                    && candidate.contains("\"body\":\"" + body + "\""));
            return frame.substring(frame.indexOf("\n\n") + 2).replace("\u0000", "").trim();
        }

        boolean hasNoMessage(String body, Duration timeout) throws InterruptedException {
            long deadline = System.nanoTime() + timeout.toNanos();
            while (System.nanoTime() < deadline) {
                String frame = frames.poll(Math.max(1, deadline - System.nanoTime()), TimeUnit.NANOSECONDS);
                if (frame == null) {
                    return true;
                }
                if (frame.startsWith("MESSAGE") && frame.contains("\"body\":\"" + body + "\"")) {
                    return false;
                }
            }
            return true;
        }

        List<String> diagnostics() {
            return List.copyOf(frames);
        }

        @Override
        public void onOpen(WebSocket webSocket) {
            this.socket = webSocket;
            webSocket.request(1);
        }

        @Override
        public CompletableFuture<?> onText(WebSocket webSocket, CharSequence data, boolean last) {
            synchronized (fragments) {
                fragments.append(data);
                if (last) {
                    String frame = fragments.toString();
                    fragments.setLength(0);
                    if (!frame.isBlank()) {
                        frames.offer(frame);
                    }
                }
            }
            webSocket.request(1);
            return CompletableFuture.completedFuture(null);
        }

        @Override
        public CompletableFuture<?> onClose(WebSocket webSocket, int statusCode, String reason) {
            closed = true;
            frames.offer("CLOSED " + statusCode + " " + reason);
            return CompletableFuture.completedFuture(null);
        }

        @Override
        public void onError(WebSocket webSocket, Throwable error) {
            frames.offer("CLIENT_ERROR " + error.getClass().getSimpleName());
        }

        void close() throws Exception {
            heartbeatScheduler.shutdownNow();
            if (socket != null && !socket.isOutputClosed()) {
                socket.sendClose(WebSocket.NORMAL_CLOSURE, "test complete").get(2, TimeUnit.SECONDS);
            }
        }
    }
}
