import {allowedAthletes, webhookKey, webhookVerifyToken} from './_lib/env.js';
import {json} from './_lib/http.js';
import {TOKENS_KEY} from './_lib/keys.js';
import {redis} from './_lib/redis.js';
import {isActivityRead} from './_lib/segments.js';
import {forgetTokens, isRevoked} from './_lib/strava.js';
import {isStravaId, readStravaJson} from './_lib/strava-ids.js';
import {applyRideRules, refreshActivity} from './_lib/sync.js';

type StravaEvent = {
  object_type: 'activity' | 'athlete';
  object_id: string;
  aspect_type: 'create' | 'update' | 'delete';
  owner_id: string;
  updates?: Record<string, string>;
};

/** Strava checks the subscription by asking us to echo a challenge, with the token we gave it. */
export const GET = (request: Request): Response => {
  const params = new URL(request.url).searchParams;

  if ('subscribe' !== params.get('hub.mode') || webhookVerifyToken() !== params.get('hub.verify_token')) {
    return json({error: 'Not allowed'}, 403);
  }

  return json({'hub.challenge': params.get('hub.challenge')});
};

/**
 * Strava tells us when an activity is created, changed or deleted, and when a rider
 * disconnects. Strava does not sign these calls: they come to an address only it knows
 * (/api/webhook/<key>, the key as ?key= through vercel.json), and nothing here trusts the event:
 * its id must be one, activities are fetched again from Strava, ride rules run only the first
 * time an activity is read, and a disconnect is checked with Strava before the tokens are
 * dropped. The rider's data stays: Disconnect in Settings deletes it.
 */
export const POST = async (request: Request): Promise<Response> => {
  if (webhookKey() !== new URL(request.url).searchParams.get('key')) return json({error: 'Not allowed'}, 403);

  // Its ids are numbers with no string twin: read as text, so a 64-bit id stays whole.
  const event = await readStravaJson<StravaEvent>(request).catch(() => null);

  // Only riders on the list who logged in have tokens; anything else is not ours.
  if (
    null === event ||
    !allowedAthletes().includes(event.owner_id) ||
    null === (await redis().hget(TOKENS_KEY, event.owner_id))
  ) {
    return json({ok: true});
  }

  if ('activity' === event.object_type && isStravaId(event.object_id)) {
    const isNew = 'create' === event.aspect_type && !(await isActivityRead(event.owner_id, event.object_id));
    const activity = await refreshActivity(event.owner_id, event.object_id);
    if (isNew) await applyRideRules(event.owner_id, activity);
  }

  if ('athlete' === event.object_type && 'false' === event.updates?.authorized && (await isRevoked(event.owner_id))) {
    await forgetTokens(event.owner_id);
  }

  return json({ok: true});
};
