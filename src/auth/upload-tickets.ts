import { Injectable } from '@nestjs/common';
import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';

const LIFETIME_MS = 15 * 60 * 1000;

const sign = (key: Buffer, body: string) =>
  createHmac('sha256', key).update(body).digest('base64url');

// Short-lived passes that let a staff member's browser send a file straight here, so big photos
// don't pass through the website's own server, which can't take them. They only open upload
// routes, and stop working after 15 minutes or when the server restarts.
@Injectable()
export class UploadTickets {
  private readonly key = randomBytes(32);

  issue(userId: string, now = Date.now()) {
    const expiresAt = now + LIFETIME_MS;
    const body = Buffer.from(JSON.stringify({ u: userId, e: expiresAt })).toString('base64url');
    return { ticket: `${body}.${sign(this.key, body)}`, expiresAt: new Date(expiresAt) };
  }

  userIdOf(ticket: string, now = Date.now()): string | null {
    const [body, signature] = ticket.split('.');
    if (!body || !signature) return null;
    const expected = Buffer.from(sign(this.key, body));
    const given = Buffer.from(signature);
    if (expected.length !== given.length || !timingSafeEqual(expected, given)) return null;
    const { u, e } = JSON.parse(Buffer.from(body, 'base64url').toString()) as {
      u: string;
      e: number;
    };
    return typeof u === 'string' && typeof e === 'number' && e > now ? u : null;
  }
}
