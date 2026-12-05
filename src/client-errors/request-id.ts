import { randomUUID } from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';

export const REQUEST_ID_HEADER = 'x-request-id';
const VALID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Every request gets an ID, the website's own if it sent a good one. It goes back in the
// response, so a problem someone saw in the browser can be matched to what happened here.
export function giveRequestId(request: Request, response: Response, next: NextFunction) {
  const sent = request.headers[REQUEST_ID_HEADER];
  const id = typeof sent === 'string' && VALID.test(sent) ? sent.toLowerCase() : randomUUID();
  request.headers[REQUEST_ID_HEADER] = id;
  response.setHeader(REQUEST_ID_HEADER, id);
  next();
}

export function requestIdOf(request: Request): string | null {
  const id = request.headers[REQUEST_ID_HEADER];
  return typeof id === 'string' ? id : null;
}
