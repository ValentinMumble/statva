import {json} from './_lib/http.js';
import {athleteKey} from './_lib/keys.js';
import {redis} from './_lib/redis.js';
import {readSession} from './_lib/session.js';
import {stravaGet} from './_lib/strava.js';
import {quoteIds, readStravaJson, withStringIds} from './_lib/strava-ids.js';

// The only Strava calls the app makes. Anything else is refused.
const ALLOWED_PATHS = [
  /^athlete$/,
  /^athlete\/activities$/,
  /^activities\/\d+$/,
  /^activities\/\d+\/photos$/,
  /^activities\/\d+\/comments$/,
  /^activities\/\d+\/streams$/,
  /^athletes\/\d+\/routes$/,
  /^routes\/\d+\/streams$/,
  // One segment, for its shape on the KOM hunt's map.
  /^segments\/\d+$/,
];
const ALLOWED_PARAMS = ['page', 'per_page', 'page_size', 'size', 'photo_sources', 'keys', 'key_by_type'];

/** Calls Strava for the logged-in athlete. */
export const GET = async (request: Request): Promise<Response> => {
  const athleteId = readSession(request);

  if (null === athleteId) return json({error: 'Not logged in'}, 401);

  const params = new URL(request.url).searchParams;
  const path = params.get('path') ?? '';

  // Routes only of the rider logged in.
  const athlete = path.match(/^athletes\/(\d+)\//)?.[1];
  if (!ALLOWED_PATHS.some(pattern => pattern.test(path)) || (undefined !== athlete && athlete !== athleteId)) {
    return json({error: 'Not allowed'}, 403);
  }

  const query = new URLSearchParams(
    ALLOWED_PARAMS.filter(name => params.has(name)).map(name => [name, params.get(name) ?? '']),
  );
  // The profile (name, gear, FTP) is kept, so the app still has it when Strava does not answer.
  if ('athlete' === path) {
    const profileKey = athleteKey(athleteId, 'profile');
    const response = await stravaGet(athleteId, path, query).catch(() => null);
    if (response?.ok) {
      const profile = await readStravaJson(response);
      await redis().set(profileKey, profile);
      return json(profile);
    }
    const kept = await redis().get(profileKey);
    return null === kept ? json({error: 'Strava did not answer'}, 502) : json(withStringIds(kept));
  }

  const response = await stravaGet(athleteId, path, query);

  // Ids as strings, so the browser never rounds a 64-bit one.
  return new Response(quoteIds(await response.text()), {
    status: response.status,
    headers: {'Content-Type': 'application/json'},
  });
};
