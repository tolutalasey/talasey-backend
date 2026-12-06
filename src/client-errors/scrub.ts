import { createHash } from 'node:crypto';

const EMAIL = /[\w.+-]+@[\w-]+(\.[\w-]+)+/g;
const CARD_LIKE = /\d[\d -]{10,}\d/g;
const BEARER = /bearer\s+[\w.~+/-]+=*/gi;
const SECRET_PAIR =
  /\b(password|pass|token|secret|ticket|key|code)(["']?\s*[:=]\s*["']?)[^\s"'&,}]+/gi;
const LONG_TOKEN = /\b[\w-]{32,}\.[\w-]+\.[\w-]+\b|\b[A-Za-z0-9_-]{40,}\b/g;

const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi;
const NUMBER = /\b\d+\b/g;
const HEX_ID = /\b[0-9a-f]{12,}\b/gi;

// IDs in a message, such as "Saving content-<id> failed", read better as :id than as [hidden].
export const withoutIds = (text: string) => text.replace(UUID, ':id');

// Takes out anything private before a message is stored: emails, card numbers, tokens, passwords.
export function scrub(text: string, max = 1000): string {
  // IDs are set aside first, so their digits are never mistaken for a card number.
  const ids: string[] = [];
  const kept = text.replace(UUID, (id) => `«${ids.push(id) - 1}»`);
  return (
    kept
      // The database refuses the null character, which can come in with a damaged file's bytes.
      .replaceAll(String.fromCharCode(0), '')
      .replace(BEARER, 'Bearer [hidden]')
      .replace(SECRET_PAIR, '$1$2[hidden]')
      .replace(LONG_TOKEN, '[hidden]')
      .replace(EMAIL, '[email]')
      .replace(CARD_LIKE, '[number]')
      .replace(/«(\d+)»/g, (_, index: string) => ids[Number(index)] ?? '')
      .slice(0, max)
  );
}

// The page or endpoint without its query and with ids and numbers swapped out, so
// /admin/products/123 and /admin/products/456 count as the same place.
export function placeOf(path: string): string {
  return (path.split(/[?#]/)[0] ?? '')
    .replace(UUID, ':id')
    .replace(HEX_ID, ':id')
    .replace(NUMBER, ':n')
    .toLowerCase()
    .slice(0, 300);
}

function wordingOf(message: string): string {
  return message
    .replace(UUID, ':id')
    .replace(HEX_ID, ':id')
    .replace(NUMBER, ':n')
    .toLowerCase()
    .trim();
}

export function fingerprintOf(area: string, message: string, page: string): string {
  return createHash('sha256')
    .update(`${area}|${wordingOf(message)}|${placeOf(page)}`)
    .digest('hex');
}
