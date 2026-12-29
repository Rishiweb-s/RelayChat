import { describe, expect, it } from 'vitest';
import {
  editMessageSchema,
  searchMessagesQuerySchema,
  sendMessageSchema,
  updateProfileSchema,
} from '../../server/validation/api.schemas.ts';
import { socketSendMessageSchema } from '../../server/sockets/socket.schemas.ts';
import { getInitials, getSafeExternalUrl, getSafeImageUrl } from '../../src/utils/safeUrl.ts';
import { messageDraftSchema, profileFormSchema } from '../../src/utils/validation.ts';

const VALID_CONV_ID = '11111111-1111-4111-8111-111111111111';
const VALID_CLIENT_ID = '22222222-2222-4222-8222-222222222222';

describe('URL safety helpers', () => {
  it('accepts safe https/http and single-slash relative image paths', () => {
    expect(getSafeImageUrl('https://cdn.example.com/a.png')).toBe('https://cdn.example.com/a.png');
    expect(getSafeImageUrl('http://localhost:3000/a.png')).toBe('http://localhost:3000/a.png');
    expect(getSafeImageUrl('/assets/avatar.png')).toBe('/assets/avatar.png');
  });

  it('blocks javascript:, data:, and protocol-relative // URLs', () => {
    expect(getSafeImageUrl('javascript:alert(1)')).toBeNull();
    expect(getSafeImageUrl('data:image/svg+xml,<svg onload=alert(1)>')).toBeNull();
    expect(getSafeImageUrl('//evil.example.com/x.png')).toBeNull();
    expect(getSafeExternalUrl('//evil.example.com/file.pdf')).toBeNull();
    expect(getSafeExternalUrl('/relative/path.pdf')).toBeNull();
    expect(getSafeExternalUrl('javascript:void(0)')).toBeNull();
    expect(getSafeExternalUrl('https://example.com/doc.pdf')).toBe('https://example.com/doc.pdf');
  });

  it('computes initials safely', () => {
    expect(getInitials('Ada Lovelace')).toBe('AL');
    expect(getInitials('Grace')).toBe('GR');
    expect(getInitials('')).toBe('U');
    expect(getInitials(null)).toBe('U');
  });
});

describe('Server REST & Socket validation schemas', () => {
  it('rejects empty text messages and oversized content', () => {
    expect(
      sendMessageSchema.safeParse({
        conversationId: VALID_CONV_ID,
        clientMessageId: VALID_CLIENT_ID,
        content: '   ',
      }).success,
    ).toBe(false);

    expect(
      sendMessageSchema.safeParse({
        conversationId: VALID_CONV_ID,
        clientMessageId: VALID_CLIENT_ID,
        content: 'a'.repeat(4001),
      }).success,
    ).toBe(false);
  });

  it('validates attachment URLs, MIME allowlist, image cross-check, and 10 MB cap', () => {
    expect(
      sendMessageSchema.safeParse({
        conversationId: VALID_CONV_ID,
        clientMessageId: VALID_CLIENT_ID,
        messageType: 'image',
        attachmentUrl: 'https://cdn.example.com/photo.png',
        attachmentMimeType: 'image/png',
        attachmentSizeBytes: 512_000,
      }).success,
    ).toBe(true);

    expect(
      sendMessageSchema.safeParse({
        conversationId: VALID_CONV_ID,
        clientMessageId: VALID_CLIENT_ID,
        messageType: 'image',
        attachmentUrl: 'javascript:alert(1)',
      }).success,
    ).toBe(false);

    expect(
      sendMessageSchema.safeParse({
        conversationId: VALID_CONV_ID,
        clientMessageId: VALID_CLIENT_ID,
        messageType: 'file',
        attachmentUrl: 'https://cdn.example.com/malware.exe',
        attachmentMimeType: 'application/x-msdownload',
      }).success,
    ).toBe(false);

    expect(
      sendMessageSchema.safeParse({
        conversationId: VALID_CONV_ID,
        clientMessageId: VALID_CLIENT_ID,
        messageType: 'file',
        attachmentUrl: 'https://cdn.example.com/huge.pdf',
        attachmentMimeType: 'application/pdf',
        attachmentSizeBytes: 15 * 1024 * 1024,
      }).success,
    ).toBe(false);

    expect(
      sendMessageSchema.safeParse({
        conversationId: VALID_CONV_ID,
        clientMessageId: VALID_CLIENT_ID,
        messageType: 'image',
        attachmentUrl: 'https://cdn.example.com/doc.pdf',
        attachmentMimeType: 'application/pdf',
      }).success,
    ).toBe(false);

    expect(
      socketSendMessageSchema.safeParse({
        conversationId: VALID_CONV_ID,
        clientMessageId: VALID_CLIENT_ID,
        messageType: 'image',
        attachmentUrl: 'https://cdn.example.com/doc.pdf',
        attachmentMimeType: 'application/pdf',
      }).success,
    ).toBe(false);
  });

  it('rejects protocol-relative avatar URLs and invalid usernames', () => {
    expect(updateProfileSchema.safeParse({ avatarUrl: '//evil.example.com/a.png' }).success).toBe(
      false,
    );
    expect(updateProfileSchema.safeParse({ avatarUrl: 'https://example.com/a.png' }).success).toBe(
      true,
    );
    expect(updateProfileSchema.safeParse({ username: 'bad handle!' }).success).toBe(false);
    expect(updateProfileSchema.safeParse({}).success).toBe(false);
  });

  it('validates search and edit schemas', () => {
    expect(searchMessagesQuerySchema.safeParse({ q: '   ' }).success).toBe(false);
    expect(searchMessagesQuerySchema.safeParse({ q: 'hello', limit: '10' }).success).toBe(true);
    expect(editMessageSchema.safeParse({ content: '   ' }).success).toBe(false);
    expect(editMessageSchema.safeParse({ content: 'Updated text' }).success).toBe(true);
  });
});

describe('Frontend form validation schemas', () => {
  it('enforces profile and message draft boundaries', () => {
    expect(
      profileFormSchema.safeParse({
        displayName: 'Ada Lovelace',
        username: 'ada_lovelace',
        bio: 'Analytical engine enthusiast.',
      }).success,
    ).toBe(true);
    expect(
      profileFormSchema.safeParse({
        displayName: 'A',
        username: 'x',
        bio: '',
      }).success,
    ).toBe(false);
    expect(messageDraftSchema.safeParse({ content: 'Hello!' }).success).toBe(true);
    expect(messageDraftSchema.safeParse({ content: '' }).success).toBe(false);
  });
});
