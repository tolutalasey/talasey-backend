import { describe, expect, it } from 'vitest';
import { UploadTickets } from './upload-tickets.js';

describe('UploadTickets', () => {
  const tickets = new UploadTickets();

  it('opens for the staff member it was made for, until it runs out', () => {
    const { ticket } = tickets.issue('user-1', 0);
    expect(tickets.userIdOf(ticket, 60_000)).toBe('user-1');
    expect(tickets.userIdOf(ticket, 16 * 60_000)).toBeNull();
  });

  it('refuses a changed or made-up ticket', () => {
    const { ticket } = tickets.issue('user-1');
    const [body] = ticket.split('.');
    const other = Buffer.from(JSON.stringify({ u: 'user-2', e: Date.now() + 60_000 })).toString(
      'base64url',
    );
    expect(tickets.userIdOf(`${other}.${ticket.split('.')[1]}`)).toBeNull();
    expect(tickets.userIdOf(`${body}.nope`)).toBeNull();
    expect(tickets.userIdOf('session-token')).toBeNull();
  });

  it('does not work on another server', () => {
    expect(new UploadTickets().userIdOf(tickets.issue('user-1').ticket)).toBeNull();
  });
});
