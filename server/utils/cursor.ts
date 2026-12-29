import { z } from 'zod';
import { AppError } from './AppError.ts';

const CursorSchema = z.object({
  createdAt: z.string().datetime(),
  id: z.string().uuid(),
});

export interface MessageCursor {
  createdAt: Date;
  id: string;
}

export const encodeMessageCursor = (createdAt: Date, id: string): string => {
  const payload = JSON.stringify({
    createdAt: createdAt.toISOString(),
    id,
  });
  return Buffer.from(payload, 'utf8').toString('base64url');
};

export const decodeMessageCursor = (encoded: string): MessageCursor => {
  try {
    const raw = Buffer.from(encoded, 'base64url').toString('utf8');
    const parsed = CursorSchema.parse(JSON.parse(raw));
    const date = new Date(parsed.createdAt);
    if (Number.isNaN(date.getTime())) {
      throw new Error('Invalid date');
    }
    return { createdAt: date, id: parsed.id };
  } catch {
    throw new AppError(400, 'INVALID_CURSOR', 'Pagination cursor is malformed.');
  }
};

export const escapeLikePattern = (input: string): string =>
  input.replace(/[\\%_]/g, (char) => `\\${char}`);

export const getPgErrorCode = (error: unknown): string | undefined => {
  if (typeof error !== 'object' || error === null) return undefined;
  if ('code' in error && typeof (error as { code?: unknown }).code === 'string') {
    return (error as { code: string }).code;
  }
  if ('cause' in error) {
    return getPgErrorCode((error as { cause: unknown }).cause);
  }
  return undefined;
};
