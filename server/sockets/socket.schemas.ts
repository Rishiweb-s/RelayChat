import { z } from 'zod';
import {
  ALLOWED_ATTACHMENT_MIME_TYPES,
  MAX_ATTACHMENT_SIZE_BYTES,
} from '../validation/api.schemas.ts';

export const joinLeaveSchema = z.object({
  conversationId: z.string().uuid(),
});

const safeHttpUrlSchema = z
  .string()
  .trim()
  .max(1000)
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

export const socketSendMessageSchema = z
  .object({
    conversationId: z.string().uuid(),
    clientMessageId: z.string().uuid(),
    content: z.string().trim().max(4000).optional().default(''),
    messageType: z.enum(['text', 'image', 'file']).optional().default('text'),
    attachmentUrl: safeHttpUrlSchema.nullable().optional(),
    attachmentMimeType: z.enum(ALLOWED_ATTACHMENT_MIME_TYPES).nullable().optional(),
    attachmentSizeBytes: z
      .number()
      .int()
      .min(0)
      .max(MAX_ATTACHMENT_SIZE_BYTES)
      .nullable()
      .optional(),
  })
  .superRefine((data, ctx) => {
    if (data.messageType === 'text' && !data.content) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['content'],
        message: 'Message content cannot be empty.',
      });
    }
    if ((data.messageType === 'image' || data.messageType === 'file') && !data.attachmentUrl) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['attachmentUrl'],
        message: 'Attachment URL is required.',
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

export const socketDeliveredSchema = z.object({
  conversationId: z.string().uuid(),
  messageIds: z.array(z.string().uuid()).min(1).max(50),
});

export const socketReadSchema = z.object({
  conversationId: z.string().uuid(),
  lastReadMessageId: z.string().uuid(),
});

export const typingSchema = z.object({
  conversationId: z.string().uuid(),
});

export const presenceSubscribeSchema = z.object({
  userIds: z.array(z.string().uuid()).min(1).max(50),
});
