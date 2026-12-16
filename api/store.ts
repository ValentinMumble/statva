import {CHANGING_NAMES, changesSince} from './_lib/changes.js';
import {json} from './_lib/http.js';
import {athleteKey} from './_lib/keys.js';
import {redis} from './_lib/redis.js';
import {SEGMENTS, unpackSegment, unpackSegments} from './_lib/segments.js';
import {readSession} from './_lib/session.js';
import {newestFirst, withStringIds} from './_lib/strava-ids.js';
import {RIDER_NAMES, SERVER_NAMES} from './_lib/sync.js';

// A function response is capped at 4.5 MB, and the activity data is bigger, so large
// hashes are read a page at a time, the pages all at once. Page sizes follow the largest
// entries: summaries stay under 3.5 KB (450 is under 1.6 MB), details are mostly under
// 10 KB (150 is about 1.5 MB), segments are about 0.4 KB (2500 is about 1 MB).
const PAGE_SIZES: Record<string, number> = {activities: 450, details: 150, segments: 2500};
const PAGE_SIZE = 150;

type Command =
  | {command: 'hgetall'; name: string}
  | {command: 'hpage'; name: string; page: number}
  | {command: 'hchanges'; name: string; since: number}
  | {command: 'hget'; name: string; field: string}
  | {command: 'hmget'; name: string; fields: string[]}
  | {command: 'hlatest'; name: string; count: number}
  | {command: 'hset'; name: string; field: string; value: unknown}
  | {command: 'hdel'; name: string; field: string};

const READS = ['hgetall', 'hpage', 'hchanges', 'hget', 'hmget', 'hlatest'];
// A few entries at a time, like the details of the activities on the home page.
const MAX_FIELDS = 50;

/**
 * Reads and writes the logged-in rider's own data. The rider's prefix is added here, so
 * no request can reach another rider's data or the Strava tokens. Activities and their
 * details are read-only: only the server writes them, from Strava.
 */
export const POST = async (request: Request): Promise<Response> => {
  const athleteId = readSession(request);

  if (null === athleteId) return json({error: 'Not logged in'}, 401);

  const body = (await request.json().catch(() => null)) as Command | null;
  const writable = RIDER_NAMES.includes(body?.name ?? '');
  const readable = writable || SERVER_NAMES.includes(body?.name ?? '');

  if (null === body || !readable || (!writable && !READS.includes(body.command))) {
    return json({error: 'Not allowed'}, 403);
  }

  const key = athleteKey(athleteId, body.name);
  // Segments are stored as lists of values: the browser gets them by field name, as before.
  const named = <T>(entries: T): T | Record<string, unknown> =>
    SEGMENTS === body.name ? unpackSegments(entries as Record<string, unknown> | null) : entries;
  // Activities stored before Strava ids were strings get them as strings.
  const answer = (value: unknown): Response => json(CHANGING_NAMES.includes(body.name) ? withStringIds(value) : value);

  switch (body.command) {
    case 'hgetall':
      return answer(named(await redis().hgetall(key)));
    case 'hpage': {
      // Newest first, like hlatest, with the page count so the first answer tells how many
      // more to ask for, all at once, and the time to ask for changes from later.
      const at = Date.now();
      const size = PAGE_SIZES[body.name] ?? PAGE_SIZE;
      const page = Math.max(0, Math.floor(Number(body.page)) || 0);
      const fields = (await redis().hkeys(key)).map(String).sort(newestFirst);
      const slice = fields.slice(page * size, (page + 1) * size);

      return json({
        at,
        pages: Math.ceil(fields.length / size),
        entries: 0 === slice.length ? {} : withStringIds(named((await redis().hmget(key, ...slice)) ?? {})),
      });
    }
    case 'hchanges':
      // What changed since a whole read, for a browser that kept it.
      return CHANGING_NAMES.includes(body.name)
        ? json(await changesSince(athleteId, body.name, Number(body.since) || 0, PAGE_SIZES[body.name]))
        : json({error: 'Not allowed'}, 403);
    case 'hget': {
      const value = await redis().hget(key, String(body.field));

      return answer(SEGMENTS === body.name ? unpackSegment(String(body.field), value) : value);
    }
    case 'hlatest': {
      // Strava ids grow over time, so the highest ones are the newest activities: a screen
      // can show those at once, before the whole hash has arrived.
      const count = Math.min(Math.max(1, Math.floor(Number(body.count)) || 20), MAX_FIELDS);
      const fields = (await redis().hkeys(key)).map(String).sort(newestFirst).slice(0, count);

      return answer(0 === fields.length ? {} : named((await redis().hmget(key, ...fields)) ?? {}));
    }
    case 'hmget': {
      const fields = (Array.isArray(body.fields) ? body.fields : []).slice(0, MAX_FIELDS).map(String);

      return answer(0 === fields.length ? {} : named((await redis().hmget(key, ...fields)) ?? {}));
    }
    case 'hset':
      return json(await redis().hset(key, {[String(body.field)]: body.value}));
    case 'hdel':
      return json(await redis().hdel(key, String(body.field)));
    default:
      return json({error: 'Unknown command'}, 400);
  }
};
