import { relations, sql } from 'drizzle-orm';
import {
  boolean,
  check,
  foreignKey,
  index,
  integer,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';

// PostgreSQL ENUM types
export const participantRoleEnum = pgEnum('participant_role', ['member', 'admin']);
export const messageTypeEnum = pgEnum('message_type', ['text', 'image', 'file', 'system']);

// 1. Users: identity linked via Firebase Auth UID plus public profile & preferences
export const users = pgTable(
  'users',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    uid: text('uid').notNull().unique(),
    username: text('username').notNull(),
    usernameLower: text('username_lower').notNull().unique(),
    email: text('email').notNull().unique(),
    displayName: text('display_name').notNull(),
    bio: text('bio').notNull().default(''),
    avatarUrl: text('avatar_url'),
    browserNotifications: boolean('browser_notifications').notNull().default(true),
    showMessagePreview: boolean('show_message_preview').notNull().default(true),
    soundEnabled: boolean('sound_enabled').notNull().default(true),
    lastSeen: timestamp('last_seen', { withTimezone: true }).notNull().defaultNow(),
    deletedAt: timestamp('deleted_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('users_last_seen_idx').on(table.lastSeen),
    check('users_username_len_chk', sql`char_length(${table.username}) >= 3 AND char_length(${table.username}) <= 30`),
    check('users_bio_len_chk', sql`char_length(${table.bio}) <= 160`),
  ],
);

// 2. Conversations: private 1-to-1 threads deduplicated via sorted participantKey
export const conversations = pgTable(
  'conversations',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    participantKey: text('participant_key').notNull().unique(),
    lastMessageId: uuid('last_message_id'),
    lastMessagePreview: text('last_message_preview'),
    lastMessageSenderId: uuid('last_message_sender_id').references(() => users.id, {
      onDelete: 'set null',
    }),
    lastMessageAt: timestamp('last_message_at', { withTimezone: true }).notNull().defaultNow(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index('conversations_last_msg_at_idx').on(table.lastMessageAt.desc())],
);

// 3. ConversationParticipants: normalized membership join table with archive/read cursor
export const conversationParticipants = pgTable(
  'conversation_participants',
  {
    conversationId: uuid('conversation_id')
      .notNull()
      .references(() => conversations.id, { onDelete: 'cascade' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    role: participantRoleEnum('role').notNull().default('member'),
    isArchived: boolean('is_archived').notNull().default(false),
    lastReadAt: timestamp('last_read_at', { withTimezone: true }),
    joinedAt: timestamp('joined_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    primaryKey({
      name: 'conversation_participants_pk',
      columns: [table.conversationId, table.userId],
    }),
    index('conv_participants_user_inbox_idx').on(
      table.userId,
      table.isArchived,
      table.conversationId,
    ),
  ],
);

// 4. Messages: persistent message history with idempotency & DB-enforced membership FK
export const messages = pgTable(
  'messages',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    conversationId: uuid('conversation_id')
      .notNull()
      .references(() => conversations.id, { onDelete: 'cascade' }),
    senderId: uuid('sender_id')
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
    clientMessageId: uuid('client_message_id').notNull(),
    messageType: messageTypeEnum('message_type').notNull().default('text'),
    content: text('content').notNull().default(''),
    attachmentUrl: text('attachment_url'),
    attachmentMimeType: text('attachment_mime_type'),
    attachmentSizeBytes: integer('attachment_size_bytes'),
    editedAt: timestamp('edited_at', { withTimezone: true }),
    deletedAt: timestamp('deleted_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    // Ensures idempotent writes under retries and concurrent sends
    uniqueIndex('messages_conv_client_msg_uidx').on(table.conversationId, table.clientMessageId),
    // Exact index alignment for O(limit) keyset cursor pagination
    index('messages_conv_cursor_idx').on(
      table.conversationId,
      table.createdAt.desc(),
      table.id.desc(),
    ),
    // Enforces at DB level that only a conversation participant can send a message
    foreignKey({
      name: 'messages_sender_membership_fk',
      columns: [table.conversationId, table.senderId],
      foreignColumns: [conversationParticipants.conversationId, conversationParticipants.userId],
    }).onDelete('restrict'),
    check('messages_content_len_chk', sql`char_length(${table.content}) <= 4000`),
    check(
      'messages_attachment_size_chk',
      sql`${table.attachmentSizeBytes} IS NULL OR ${table.attachmentSizeBytes} >= 0`,
    ),
  ],
);

// 5. MessageReadReceipts: normalized per-user delivery and read state
export const messageReadReceipts = pgTable(
  'message_read_receipts',
  {
    messageId: uuid('message_id')
      .notNull()
      .references(() => messages.id, { onDelete: 'cascade' }),
    conversationId: uuid('conversation_id')
      .notNull()
      .references(() => conversations.id, { onDelete: 'cascade' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    deliveredAt: timestamp('delivered_at', { withTimezone: true }),
    readAt: timestamp('read_at', { withTimezone: true }),
  },
  (table) => [
    primaryKey({
      name: 'message_read_receipts_pk',
      columns: [table.messageId, table.userId],
    }),
    // Enforces at DB level that only participants can record delivery/read receipts
    foreignKey({
      name: 'receipts_participant_membership_fk',
      columns: [table.conversationId, table.userId],
      foreignColumns: [conversationParticipants.conversationId, conversationParticipants.userId],
    }).onDelete('cascade'),
    index('receipts_conv_user_read_idx').on(table.conversationId, table.userId, table.readAt),
  ],
);

// 6. UserSessions: active/revocable device & Socket.io session metadata
export const userSessions = pgTable(
  'user_sessions',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    sessionTokenHash: text('session_token_hash').notNull().unique(),
    deviceLabel: text('device_label').notNull().default(''),
    socketId: text('socket_id'),
    lastActiveAt: timestamp('last_active_at', { withTimezone: true }).notNull().defaultNow(),
    revokedAt: timestamp('revoked_at', { withTimezone: true }),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('user_sessions_user_revoked_idx').on(table.userId, table.revokedAt),
    index('user_sessions_expires_at_idx').on(table.expiresAt),
  ],
);

// Relational mappings for type-safe Drizzle queries
export const usersRelations = relations(users, ({ many }) => ({
  participations: many(conversationParticipants),
  sentMessages: many(messages),
  receipts: many(messageReadReceipts),
  sessions: many(userSessions),
}));

export const conversationsRelations = relations(conversations, ({ one, many }) => ({
  participants: many(conversationParticipants),
  messages: many(messages),
  lastMessageSender: one(users, {
    fields: [conversations.lastMessageSenderId],
    references: [users.id],
  }),
}));

export const conversationParticipantsRelations = relations(
  conversationParticipants,
  ({ one }) => ({
    conversation: one(conversations, {
      fields: [conversationParticipants.conversationId],
      references: [conversations.id],
    }),
    user: one(users, {
      fields: [conversationParticipants.userId],
      references: [users.id],
    }),
  }),
);

export const messagesRelations = relations(messages, ({ one, many }) => ({
  conversation: one(conversations, {
    fields: [messages.conversationId],
    references: [conversations.id],
  }),
  sender: one(users, {
    fields: [messages.senderId],
    references: [users.id],
  }),
  receipts: many(messageReadReceipts),
}));

export const messageReadReceiptsRelations = relations(messageReadReceipts, ({ one }) => ({
  message: one(messages, {
    fields: [messageReadReceipts.messageId],
    references: [messages.id],
  }),
  conversation: one(conversations, {
    fields: [messageReadReceipts.conversationId],
    references: [conversations.id],
  }),
  user: one(users, {
    fields: [messageReadReceipts.userId],
    references: [users.id],
  }),
}));

export const userSessionsRelations = relations(userSessions, ({ one }) => ({
  user: one(users, {
    fields: [userSessions.userId],
    references: [users.id],
  }),
}));

export type User = typeof users.$inferSelect;
export type NewUser = typeof users.$inferInsert;
export type Conversation = typeof conversations.$inferSelect;
export type ConversationParticipant = typeof conversationParticipants.$inferSelect;
export type Message = typeof messages.$inferSelect;
export type MessageReadReceipt = typeof messageReadReceipts.$inferSelect;
export type UserSession = typeof userSessions.$inferSelect;
