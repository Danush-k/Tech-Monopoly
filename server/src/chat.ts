/** Room chat: 200 characters, one message a second, plain text only. */
import { randomUUID } from 'node:crypto';
import { CHAT_MAX_LENGTH, CHAT_RATE_LIMIT_MS, type ChatMessage, type RoomState } from '@tm/shared';

const lastSent = new Map<string, number>();

/** Escapes everything; chat is rendered as plain text, never as markup. */
export function escapeText(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function sendChat(
  state: RoomState,
  author: { teamId: string | null; name: string; key: string },
  text: string,
  now: number,
): { ok: boolean; error?: string; message?: ChatMessage } {
  const trimmed = text.trim();
  if (trimmed.length === 0) return { ok: false, error: 'Write something first' };
  if (trimmed.length > CHAT_MAX_LENGTH) {
    return { ok: false, error: `Messages are at most ${CHAT_MAX_LENGTH} characters` };
  }
  const last = lastSent.get(author.key) ?? 0;
  if (now - last < CHAT_RATE_LIMIT_MS) return { ok: false, error: 'One message a second, please' };
  lastSent.set(author.key, now);

  const message: ChatMessage = {
    id: randomUUID(),
    roomId: state.id,
    teamId: author.teamId,
    authorName: escapeText(author.name),
    text: escapeText(trimmed),
    at: now,
    deleted: false,
  };
  state.chat.push(message);
  return { ok: true, message };
}

export function deleteChat(state: RoomState, messageId: string): boolean {
  const message = state.chat.find((m) => m.id === messageId);
  if (!message) return false;
  message.deleted = true;
  message.text = '';
  return true;
}

/** Only https links are allowed anywhere teams can submit a URL. */
export function isSafeLink(url: string): boolean {
  try {
    return new URL(url).protocol === 'https:';
  } catch {
    return false;
  }
}
