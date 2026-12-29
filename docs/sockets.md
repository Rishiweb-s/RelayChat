# RelayChat: Socket.io Event Specification (Phase 1)

**Transport:** WebSocket with HTTP long-polling fallback, mounted on the same Node.js HTTP server (`:3000`).
**Authentication:** Verified in `io.use()` handshake middleware using `socket.handshake.auth.token` (JWT access token). Unauthenticated sockets are rejected with `connect_error` (`UNAUTHORIZED`) before joining any room.

---

## 1. Room Isolation Strategy

| Room Name | Who Joins | Purpose |
|---|---|---|
| `user:<userId>` | Every authenticated socket of that user (automatically on connect) | Direct notifications, multi-tab sync, read/delivery acks across tabs |
| `conv:<conversationId>` | Joined via `conversation:join` **only after** verifying `conversation_participants` membership in PostgreSQL | Typing updates, active-thread message broadcasts |

Clients **cannot** supply their own `senderId`, `userId`, or room names bypassing server membership checks.

---

## 2. Client-to-Server Events

All events validate payloads with Zod, enforce per-socket event rate limits, and return structured acknowledgements `{ ok: true, data } | { ok: false, error }`.

| Event | Payload Schema | Rate Limit | Authorization & Server Action |
|---|---|---|---|
| `conversation:join` | `{ conversationId: string }` | 20 / 10s | Verify PostgreSQL `conversation_participants` membership. Join `conv:<conversationId>`. Return `{ joined: true }`. |
| `conversation:leave` | `{ conversationId: string }` | 20 / 10s | Leave `conv:<conversationId>`. Stop any active typing indicator. |
| `message:send` | `{ conversationId: string, clientMessageId: uuid, content: string, messageType?: 'text' }` | 15 / 5s | Verify membership & block status. Persist via `MessageService` (idempotent on `clientMessageId`). **Only after DB commit**: ACK sender with `status: 'sent'` + canonical message; emit `message:received` to `user:<recipientId>` and `conv:<conversationId>`; emit `notification:new` if recipient is not viewing the thread. |
| `message:delivered` | `{ conversationId: string, messageIds: string[] }` | 30 / 5s | Verify membership. Record `deliveredTo` for recipient's own unread incoming messages. Emit `message:delivered` to sender (`user:<senderId>`). |
| `message:read` | `{ conversationId: string, lastReadMessageId: string }` | 20 / 5s | Verify membership. Mark messages up to `lastReadMessageId` read by caller. Emit `message:read` to sender (`user:<senderId>`). |
| `typing:start` | `{ conversationId: string }` | 10 / 5s | Verify membership. Broadcast `typing:update` (`isTyping: true`) to other participant in `conv:<conversationId>`. |
| `typing:stop` | `{ conversationId: string }` | 10 / 5s | Verify membership. Broadcast `typing:update` (`isTyping: false`) to other participant in `conv:<conversationId>`. |
| `presence:subscribe` | `{ userIds: string[] }` *(max 50)* | 10 / 10s | Filter `userIds` to users who share a conversation with caller (prevents scraping arbitrary user presence). Return current snapshot `{ onlineMap }` and subscribe socket to presence updates. |

---

## 3. Server-to-Client Events

| Event | Payload | Delivery Target | Meaning |
|---|---|---|---|
| `message:received` | `{ message: MessageDTO }` | `user:<recipientId>`, `user:<senderId>` (other tabs), `conv:<id>` | Canonical persisted message from server. Client reconciles optimistic item via `clientMessageId` and deduplicates idempotently. |
| `message:delivered` | `{ conversationId, messageIds, userId, at }` | `user:<senderId>` | Recipient socket confirmed receipt of the message(s). |
| `message:read` | `{ conversationId, lastReadMessageId, userId, at }` | `user:<senderId>` | Recipient marked message(s) read. |
| `typing:update` | `{ conversationId, userId, isTyping: boolean }` | `conv:<conversationId>` (excluding sender) | Ephemeral typing state. Auto-expires on client after 4s if no stop event arrives. |
| `user:online` | `{ userId }` | Authorized subscribers | User transitioned `0 → 1` active connections. |
| `user:offline` | `{ userId, lastSeen: ISOString }` | Authorized subscribers | User's final connection closed and grace timer elapsed. |
| `notification:new` | `{ conversationId, messageId, senderName, preview?: string, createdAt }` | `user:<recipientId>` | Deduplicated by `messageId`. Omits `preview` if recipient's `showMessagePreview` preference is `false`. |
| `error:event` | `{ event, code, message }` | Originating socket | Emitted for malformed/unauthorized fire-and-forget events when no ack callback was passed. |

---

## 4. Connection Lifecycle & Reconnection Sync

```
1. Client connects with valid JWT access token.
2. If token expired → client calls POST /api/auth/refresh, updates socket.auth.token, reconnects.
3. On 'connect':
   - Server joins socket to user:<userId>.
   - Server adds socketId to PresenceRegistry (broadcasts user:online only on 0 → 1 transition).
   - Client re-joins active conv:<conversationId> if viewing a thread.
   - Client calls GET /api/messages/:id (or sync delta from last known message timestamp)
     and reconciles any queued optimistic messages using the same clientMessageId.
4. On 'disconnect':
   - Server clears typing state & removes socketId from PresenceRegistry.
   - If user has 0 remaining sockets → wait 5s grace window → update DB lastSeen & emit user:offline.
5. On explicit Logout / Token Revocation / Account Deletion:
   - Server forcefully disconnects matching sockets with io.in(room).disconnectSockets(true).
```

---

## 5. Idempotency & Duplicate Prevention

- Client generates `clientMessageId = crypto.randomUUID()` **before** the first emit.
- On timeout/disconnect retry, the client re-emits the exact same `clientMessageId`.
- Server unique index `(conversation_id, client_message_id)` guarantees at most one PostgreSQL row exists.
- Client message list reducer merges by both `clientMessageId` and `_id` so reconnect sync races never create duplicate bubbles.

---

## 6. Multi-Instance Scaling Note

The Phase 2–8 implementation targets a single Node.js instance with an in-memory `PresenceRegistry` and per-socket rate-limit counters. Horizontal scaling across multiple replicas requires adding `@socket.io/redis-adapter`, shared Redis presence keys with heartbeat TTLs, and sticky sessions at the load balancer.
