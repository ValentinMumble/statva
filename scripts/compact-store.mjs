/**
 * Rewrites what was stored before the store got leaner, so old entries take the room new ones do:
 *   - activities: without what Strava sends that nothing reads
 *   - details: the same, and the full track only (the summary holds the light one)
 *   - segments: a list of values in a fixed order, instead of field names
 *
 * The server reads both the old and the new shape, so this can run at any time once that server
 * is live, and running it twice changes nothing more. Without --apply it only measures.
 *
 * Usage:
 *   node scripts/compact-store.mjs              # say what would change, change nothing
 *   node scripts/compact-store.mjs --apply      # rewrite
 */
import {Redis} from '@upstash/redis';
import {loadEnv, REDIS_KEYS} from './env.mjs';
import {
  checkSegmentOrder,
  DROPPED_FROM_DETAILS,
  packSegment,
  UNREAD_FIELDS,
  withFullTrackOnly,
  without,
} from './stored.mjs';
import {parseStravaJson} from './strava-json.mjs';

const env = loadEnv([...REDIS_KEYS, 'STRAVA_ATHLETE_IDS']);
// Values as the text stored, so nothing is parsed (and rounded) on the way.
const redis = new Redis({url: env.KV_REST_API_URL, token: env.KV_REST_API_TOKEN, automaticDeserialization: false});

const BATCH = 100;
const isApply = process.argv.includes('--apply');

// A whole number too long for JavaScript to hold exactly, outside any text.
const TEXT_OR_LONG_NUMBER = /"(?:[^"\\]|\\.)*"|(?<![\d.])-?\d{16,}(?![\d.eE])/g;
const hasLongNumber = text => (text.match(TEXT_OR_LONG_NUMBER) ?? []).some(match => !match.startsWith('"'));

const SHAPES = {
  activities: activity => without(activity, UNREAD_FIELDS),
  details: detail => withFullTrackOnly(without(detail, DROPPED_FROM_DETAILS)),
  segments: segment => (Array.isArray(segment) ? segment : packSegment(segment)),
};

const bytes = text => Buffer.byteLength(text, 'utf8');
const kilobytes = size => `${(size / 1024).toFixed(0)} KB`;

const memoryOf = async key => Number(await redis.eval("return redis.call('MEMORY','USAGE',KEYS[1])", [key], []));

/** The text of a few entries, by field, whatever shape the client answers in. */
const readTexts = async (key, fields) => {
  const answer = (await redis.hmget(key, ...fields)) ?? [];
  const values = Array.isArray(answer) ? answer : fields.map(field => answer[field]);

  return fields.map((field, index) => [field, values[index] ?? null]);
};

const compact = async (athleteId, name) => {
  const key = `athlete:${athleteId}:${name}`;
  const fields = (await redis.hkeys(key)).map(String);
  const report = {entries: fields.length, changed: 0, skipped: [], before: 0, after: 0};

  for (let start = 0; start < fields.length; start += BATCH) {
    const rewritten = {};

    for (const [field, text] of await readTexts(key, fields.slice(start, start + BATCH))) {
      if (null === text) continue;

      const stored = 'string' === typeof text ? text : JSON.stringify(text);
      report.before += bytes(stored);

      const quoted = JSON.stringify(parseStravaJson(stored));
      if (hasLongNumber(quoted)) {
        report.skipped.push(field);
        report.after += bytes(stored);
        continue;
      }

      const lean = JSON.stringify(SHAPES[name](parseStravaJson(stored)));
      report.after += bytes(lean);
      if (lean === stored || lean === quoted) continue;

      rewritten[field] = lean;
      report.changed++;
    }

    if (isApply && 0 < Object.keys(rewritten).length) await redis.hset(key, rewritten);
  }

  return report;
};

const main = async () => {
  checkSegmentOrder();

  for (const athleteId of env.STRAVA_ATHLETE_IDS.split(',').map(id => id.trim())) {
    console.log(`Athlete ${athleteId}${isApply ? '' : ' (measuring only, nothing is changed)'}`);

    for (const name of Object.keys(SHAPES)) {
      const key = `athlete:${athleteId}:${name}`;
      const memoryBefore = await memoryOf(key);
      const {entries, changed, skipped, before, after} = await compact(athleteId, name);
      const memoryAfter = isApply ? await memoryOf(key) : null;

      console.log(
        `  ${name}: ${entries} entries, ${changed} ${isApply ? 'rewritten' : 'to rewrite'}, ` +
          `${kilobytes(before)} of text to ${kilobytes(after)}, ` +
          `${kilobytes(memoryBefore)} in Redis${null === memoryAfter ? '' : ` to ${kilobytes(memoryAfter)}`}`,
      );
      if (0 < skipped.length)
        console.log(`    left alone (a number too long to rewrite safely): ${skipped.join(', ')}`);
    }
  }

  if (!isApply) console.log('Run again with --apply to rewrite.');
};

await main();
