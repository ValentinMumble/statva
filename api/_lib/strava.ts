import {recordUsage} from './budget.js';
import {allowedAthletes, env} from './env.js';
import {TOKENS_KEY} from './keys.js';
import {redis} from './redis.js';
import {readStravaJson} from './strava-ids.js';

const TOKEN_ENDPOINT = 'https://www.strava.com/oauth/token';
const API = 'https://www.strava.com/api/v3';
const DEAUTHORIZE_ENDPOINT = 'https://www.strava.com/oauth/deauthorize';
// Refresh a little early, so a token does not expire on its way to Strava.
const EXPIRY_MARGIN_SECONDS = 120;

type Tokens = {access_token: string; refresh_token: string; expires_at: number};

/** Strava refuses to renew an athlete's tokens: they took Statva's access away. */
class AccessRevokedError extends Error {}

const requestTokens = async (body: Record<string, string>): Promise<Tokens & {athlete?: {id: string}}> => {
  const response = await fetch(TOKEN_ENDPOINT, {
    method: 'POST',
    headers: {'Content-Type': 'application/json'},
    body: JSON.stringify({client_id: env('STRAVA_CLIENT_ID'), client_secret: env('STRAVA_CLIENT_SECRET'), ...body}),
  });

  if (!response.ok) {
    const isRefused = (await response.text().catch(() => '')).includes('RefreshToken');

    throw new (isRefused ? AccessRevokedError : Error)(`Strava token request failed: ${response.status}`);
  }

  return await readStravaJson<Tokens & {athlete?: {id: string}}>(response);
};

const saveTokens = async (athleteId: string, {access_token, refresh_token, expires_at}: Tokens) => {
  await redis().hset(TOKENS_KEY, {[athleteId]: {access_token, refresh_token, expires_at}});
};

/**
 * Swaps the code from Strava's consent page for tokens, and stores them for that athlete.
 * An athlete who is not on the list gets null: their access is handed straight back to
 * Strava and nothing is stored, so the webhook never brings in their activities and they
 * do not take one of the app's athlete places on Strava.
 */
const exchangeCode = async (code: string): Promise<string | null> => {
  const tokens = await requestTokens({code, grant_type: 'authorization_code'});

  if (undefined === tokens.athlete) throw new Error('Strava did not say which athlete this is');

  if (!allowedAthletes().includes(tokens.athlete.id)) {
    await fetch(DEAUTHORIZE_ENDPOINT, {method: 'POST', headers: {Authorization: `Bearer ${tokens.access_token}`}});

    return null;
  }

  await saveTokens(tokens.athlete.id, tokens);

  return tokens.athlete.id;
};

/** A valid access token for the athlete, refreshed and stored again when it has expired. */
const accessToken = async (athleteId: string): Promise<string> => {
  const tokens = await redis().hget<Tokens>(TOKENS_KEY, athleteId);

  if (null === tokens) throw new Error(`No Strava tokens for athlete ${athleteId}`);
  if (tokens.expires_at - EXPIRY_MARGIN_SECONDS > Date.now() / 1000) return tokens.access_token;

  const refreshed = await requestTokens({refresh_token: tokens.refresh_token, grant_type: 'refresh_token'});
  await saveTokens(athleteId, refreshed);

  return refreshed.access_token;
};

/** Changes an activity on Strava (name, commute, gear, mute): needs the activity:write scope. */
const stravaPut = async (athleteId: string, path: string, body: Record<string, unknown>): Promise<Response> =>
  await fetch(`${API}/${path}`, {
    method: 'PUT',
    headers: {Authorization: `Bearer ${await accessToken(athleteId)}`, 'Content-Type': 'application/json'},
    body: JSON.stringify(body),
  });

/** Sends Strava a file to make an activity of (form fields as its uploads take them): needs activity:write. */
const stravaUpload = async (athleteId: string, form: FormData): Promise<Response> =>
  await fetch(`${API}/uploads`, {
    method: 'POST',
    headers: {Authorization: `Bearer ${await accessToken(athleteId)}`},
    body: form,
  });

const stravaGet = async (athleteId: string, path: string, query = new URLSearchParams()): Promise<Response> => {
  const url = `${API}/${path}${0 < [...query].length ? `?${query}` : ''}`;
  const response = await fetch(url, {headers: {Authorization: `Bearer ${await accessToken(athleteId)}`}});
  await recordUsage(response.headers);

  return response;
};

/** Revokes Statva's access to the athlete on Strava, which invalidates every token it holds. */
const deauthorize = async (athleteId: string): Promise<void> => {
  await fetch(DEAUTHORIZE_ENDPOINT, {
    method: 'POST',
    headers: {Authorization: `Bearer ${await accessToken(athleteId)}`},
  });
};

/** Forgets an athlete's tokens, after they disconnected Statva on Strava's side. */
const forgetTokens = async (athleteId: string): Promise<void> => {
  await redis().hdel(TOKENS_KEY, athleteId);
};

/**
 * Whether Strava says the athlete took Statva's access away. Only its plain refusal counts: a rate limit reached, or
 * Strava out of order, says nothing, and the tokens are kept.
 */
const isRevoked = async (athleteId: string): Promise<boolean> => {
  try {
    return 401 === (await stravaGet(athleteId, 'athlete')).status;
  } catch (error) {
    return error instanceof AccessRevokedError;
  }
};

export {deauthorize, exchangeCode, forgetTokens, isRevoked, stravaGet, stravaPut, stravaUpload};
