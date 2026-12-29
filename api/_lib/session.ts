import {createHmac, timingSafeEqual} from 'node:crypto';
import {env} from './env.js';
import {cookie, readCookie} from './http.js';
import {isStravaId} from './strava-ids.js';

const SESSION_COOKIE = 'statva_session';
// The longest browsers keep a cookie (Chrome caps it at 400 days); each visit starts it over.
const SESSION_DAYS = 400;

const sign = (payload: string): string =>
  createHmac('sha256', env('SESSION_SECRET')).update(payload).digest('base64url');

/** A cookie that says which athlete this is, signed so it cannot be forged or edited. */
const sessionCookie = (athleteId: string): string => {
  const expiresAt = Math.floor(Date.now() / 1000) + SESSION_DAYS * 86400;
  const payload = `${athleteId}.${expiresAt}`;

  return cookie(SESSION_COOKIE, `${payload}.${sign(payload)}`, SESSION_DAYS * 86400);
};

const clearSessionCookie = (): string => cookie(SESSION_COOKIE, '', 0);

/**
 * True when another site's page asks to change something. Browsers say where a request comes from. The cookie alone is
 * not enough: every other app on vumble.dev counts as the same site for SameSite, so it goes with their requests too.
 */
const isForeignWrite = (request: Request): boolean => {
  if ('GET' === request.method || 'HEAD' === request.method) return false;

  const from = request.headers.get('sec-fetch-site');

  return null !== from && 'same-origin' !== from && 'none' !== from;
};

/** The athlete id of a valid, unexpired session, or null, also when another site asks to change something. */
const readSession = (request: Request): string | null => {
  if (isForeignWrite(request)) return null;

  const [athleteId, expiresAt, signature] = (readCookie(request, SESSION_COOKIE) ?? '').split('.');

  if (undefined === signature) return null;

  const expected = Buffer.from(sign(`${athleteId}.${expiresAt}`));
  const given = Buffer.from(signature);

  if (expected.length !== given.length || !timingSafeEqual(expected, given)) return null;
  if (Number(expiresAt) < Date.now() / 1000 || !isStravaId(athleteId)) return null;

  return athleteId;
};

export {clearSessionCookie, readSession, sessionCookie};
