import { z } from 'zod';

const safeAvatarUrlSchema = z
  .string()
  .trim()
  .max(500)
  .refine(
    (value) => {
      if (value.startsWith('/') && !value.startsWith('//')) return true;
      try {
        const parsed = new URL(value);
        return parsed.protocol === 'https:' || parsed.protocol === 'http:';
      } catch {
        return false;
      }
    },
    { message: 'Avatar URL must use http://, https://, or a relative path.' },
  )
  .nullable()
  .optional();

export const uuidParamSchema = z.object({
  id: z.string().uuid('Invalid identifier format.'),
});

export const conversationIdParamSchema = z.object({
  conversationId: z.string().uuid('Invalid conversation identifier.'),
});

export const usersQuerySchema = z.object({
  q: z.string().trim().max(64).optional().default(''),
  limit: z.coerce.number().int().min(1).max(50).optional().default(20),
});

export const updateProfileSchema = z
  .object({
    displayName: z.string().trim().min(2).max(50).optional(),
    username: z
      .string()
      .trim()
      .min(3)
      .max(30)
      .regex(/^[a-zA-Z0-9_]+$/, 'Username may only contain letters, numbers, and underscores.')
      .optional(),
    bio: z.string().trim().max(160).optional(),
    avatarUrl: safeAvatarUrlSchema,
    browserNotifications: z.boolean().optional(),
    showMessagePreview: z.boolean().optional(),
    soundEnabled: z.boolean().optional(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: 'Provide at least one profile field to update.',
  });

export const listConversationsQuerySchema = z.object({
  archived: z
    .enum(['true', 'false'])
    .optional()
    .transform((v) => v === 'true'),
  q: z.string().trim().max(64).optional().default(''),
  limit: z.coerce.number().int().min(1).max(50).optional().default(25),
});

export const createConversationSchema = z.object({
  participantId: z.string().uuid('participantId must be a valid UUID.'),
});

export const archiveConversationSchema = z.object({
  archived: z.boolean(),
});

export const ALLOWED_ATTACHMENT_MIME_TYPES = [
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif',
  'application/pdf',
  'text/plain',
] as const;

export const MAX_ATTACHMENT_SIZE_BYTES = 10 * 1024 * 1024; // 10 MB

const safeHttpUrlSchema = z
  .string()
  .trim()
  .max(1000, 'Attachment URL cannot exceed 1,000 characters.')
  .refine(
    (value) => {
      try {
        const parsed = new URL(value);
        return parsed.protocol === 'https:' || parsed.protocol === 'http:';
      } catch {
        return false;
      }
    },
    { message: 'Attachment URL must start with http:// or https://.' },
  );

export const listMessagesQuerySchema = z.object({
  cursor: z.string().max(300).optional(),
  limit: z.coerce.number().int().min(1).max(100).optional().default(30),
});

export const searchMessagesQuerySchema = z.object({
  q: z
    .string()
    .trim()
    .min(1, 'Enter a search term.')
    .max(100, 'Search term cannot exceed 100 characters.'),
  limit: z.coerce.number().int().min(1).max(30).optional().default(20),
});

export const sendMessageSchema = z
  .object({
    conversationId: z.string().uuid('conversationId must be a valid UUID.'),
    clientMessageId: z.string().uuid('clientMessageId must be a valid UUID v4.'),
    content: z
      .string()
      .trim()
      .max(4000, 'Message content cannot exceed 4,000 characters.')
      .optional()
      .default(''),
    messageType: z.enum(['text', 'image', 'file']).optional().default('text'),
    attachmentUrl: safeHttpUrlSchema.nullable().optional(),
    attachmentMimeType: z.enum(ALLOWED_ATTACHMENT_MIME_TYPES).nullable().optional(),
    attachmentSizeBytes: z
      .number()
      .int()
      .min(0)
      .max(MAX_ATTACHMENT_SIZE_BYTES, 'Attachment cannot exceed 10 MB.')
      .nullable()
      .optional(),
  })
  .superRefine((data, ctx) => {
    const hasAttachment = Boolean(data.attachmentUrl);
    if (data.messageType === 'text' && !data.content) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['content'],
        message: 'Message content cannot be empty.',
      });
    }
    if ((data.messageType === 'image' || data.messageType === 'file') && !hasAttachment) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['attachmentUrl'],
        message: 'Provide a valid https:// attachment URL for image or file messages.',
      });
    }
    if (
      data.messageType === 'image' &&
      data.attachmentMimeType &&
      !data.attachmentMimeType.startsWith('image/')
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['attachmentMimeType'],
        message: 'Image messages require an image MIME type.',
      });
    }
  });

export const editMessageSchema = z.object({
  content: z
    .string()
    .trim()
    .min(1, 'Edited message cannot be empty.')
    .max(4000, 'Message content cannot exceed 4,000 characters.'),
});

export const logoutSchema = z
  .object({
    revokeAll: z.boolean().optional().default(false),
  })
  .optional()
  .default({ revokeAll: false });
