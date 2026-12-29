import { z } from 'zod';

export const profileFormSchema = z.object({
  displayName: z
    .string()
    .trim()
    .min(2, 'Display name must be at least 2 characters.')
    .max(50, 'Display name cannot exceed 50 characters.'),
  username: z
    .string()
    .trim()
    .min(3, 'Username must be at least 3 characters.')
    .max(30, 'Username cannot exceed 30 characters.')
    .regex(/^[a-zA-Z0-9_]+$/, 'Use only letters, numbers, and underscores.'),
  bio: z
    .string()
    .trim()
    .max(160, 'Bio must be 160 characters or fewer.'),
});

export type ProfileFormValues = z.infer<typeof profileFormSchema>;

export const messageDraftSchema = z.object({
  content: z
    .string()
    .trim()
    .min(1, 'Type a message before sending.')
    .max(4000, 'Messages cannot exceed 4,000 characters.'),
});

export type MessageDraftValues = z.infer<typeof messageDraftSchema>;
