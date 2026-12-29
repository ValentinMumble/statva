import {StravaActivity, StravaSegmentEffort} from './activities.js';
import {canBackfill, readUsage} from './budget.js';
import {athleteKey} from './keys.js';
import {redis} from './redis.js';
import {stravaGet} from './strava.js';
import {newestFirst, readStravaJson} from './strava-ids.js';

/**
 * The segments a rider has ridden, for the KOM hunt: their best time on each, from the segment
 * efforts of their activities, and the fastest time anyone set (the KOM, or the QOM for a woman),
 * read from Strava one segment at a time. Strava gives apps no leaderboard, so there is no place
 * beyond the top 10 an effort may have landed in: the gap to the fastest time is what tells how
 * close a segment is.
 */

// Three hashes per rider: the segments themselves (the browser reads them), the activities whose
// efforts were read, and when each segment's fastest time is next due to be read.
const SEGMENTS = 'segments';
const READ_ACTIVITIES = 'segment-activities';
const DUE = 'segment-due';

// One Strava read each, so a few per backfill call: more segments than activities.
const ACTIVITIES_PER_CALL = 6;
const KOMS_PER_CALL = 18;
// Stored summaries checked at once for activities that cannot have segments.
const SKIP_BATCH = 50;
// A call stops reading after this long, well inside the 60 seconds its function is given: the
// next call carries on.
const CALL_MS = 40000;

const DAY_MS = 86400000;
// A segment within reach is read again each month, as its fastest time may fall; the others
// three times a year.
const CLOSE_GAP = 0.15;
const CLOSE_AGAIN_MS = 30 * DAY_MS;
const FAR_AGAIN_MS = 120 * DAY_MS;
// A segment never read is due at once, and the due time doubles as its turn: a top 10 place or a
// better time goes first, then the segments ridden most often (the rider's home roads, the ones
// they can go back to), down to those ridden once.
const DUE_FIRST = 0;
const MOST_TRIES = 1000;
// The order above replaced an arbitrary one: segments noted before it are put in order once.
const ORDER = 2;
const ORDER_FIELD = 'segmentOrder';

const firstDue = (tries: number, rank: number | null): number =>
  null !== rank ? DUE_FIRST : 1 - Math.min(tries, MOST_TRIES - 1) / MOST_TRIES;

type StoredSegment = {
  id: string;
  name: string;
  // Strava's activity type of the segment: Ride, Run...
  sport: string;
  distance: number;
  grade: number;
  climb: number;
  start: number[];
  end: number[];
  city: string | null;
  // The rider's best time (s), the day they set it and the activity it was in.
  best: number;
  bestDate: string;
  bestActivity: string;
  tries: number;
  // Their best place when an effort landed in the top 10.
  rank: number | null;
  // The fastest time anyone set (s) and when Statva read it; null until then, or when Strava
  // ranks nobody on the segment.
  kom: number | null;
  komAt: number | null;
  // How many people rode it, and how many times in all.
  athletes: number | null;
  efforts: number | null;
};

// A place on the map as stored: to 5 decimals, about a metre.
const rounded = (value: number | undefined): number | null =>
  Number.isFinite(value) ? Math.round((value as number) * 1e5) / 1e5 : null;

/**
 * A segment as stored: its values in a fixed order, with no field names and no id (the hash
 * field is the id). Field names were half of every entry, on thousands of segments. The order
 * never changes: a new value goes at the end.
 */
const packSegment = (segment: StoredSegment): unknown[] => [
  segment.name,
  segment.sport,
  segment.distance,
  segment.grade,
  segment.climb,
  rounded(segment.start[0]),
  rounded(segment.start[1]),
  rounded(segment.end[0]),
  rounded(segment.end[1]),
  segment.city,
  segment.best,
  segment.bestDate,
  segment.bestActivity,
  segment.tries,
  segment.rank,
  segment.kom,
  segment.komAt,
  segment.athletes,
  segment.efforts,
];

const placeOf = (latitude: unknown, longitude: unknown): number[] =>
  'number' === typeof latitude && 'number' === typeof longitude ? [latitude, longitude] : [];

/** A stored segment read back, whether stored as a list of values or, before that, by field name. */
const unpackSegment = (id: string, stored: unknown): StoredSegment | null => {
  if (null === stored || undefined === stored) return null;
  if (!Array.isArray(stored)) return {...(stored as StoredSegment), id};

  const [name, sport, distance, grade, climb, startLat, startLng, endLat, endLng, city, best, bestDate, bestActivity] =
    stored;
  const [tries, rank, kom, komAt, athletes, efforts] = stored.slice(13);

  return {
    id,
    name,
    sport,
    distance,
    grade,
    climb,
    start: placeOf(startLat, startLng),
    end: placeOf(endLat, endLng),
    city: city ?? null,
    best,
    bestDate,
    bestActivity: String(bestActivity),
    tries,
    rank: rank ?? null,
    kom: kom ?? null,
    komAt: komAt ?? null,
    athletes: athletes ?? null,
    efforts: efforts ?? null,
  };
};

/** Stored segments by id, read back from either shape; one that is not stored is left out. */
const unpackSegments = (stored: Record<string, unknown> | null): Record<string, StoredSegment> =>
  Object.fromEntries(
    Object.entries(stored ?? {})
      .map(([id, value]) => [id, unpackSegment(String(id), value)] as const)
      .filter((entry): entry is readonly [string, StoredSegment] => null !== entry[1]),
  );

const packSegments = (segments: Record<string, StoredSegment>): Record<string, unknown[]> =>
  Object.fromEntries(Object.entries(segments).map(([id, segment]) => [id, packSegment(segment)]));

/**
 * How the fill stands after a call. `updated` and `gone` are what it changed in the list, so a page
 * that holds the list puts just those in: the whole list is thousands of segments, 2.5 MB to read.
 */
type SegmentsReport = {
  activitiesLeft: number;
  komsLeft: number;
  changed: boolean;
  limited: boolean;
  updated: StoredSegment[];
  gone: string[];
};

/** A time as Strava writes it on a segment: "43s", "7:05" or "1:02:03", in seconds. */
const secondsOf = (text: unknown): number | null => {
  if ('string' !== typeof text) return null;

  const alone = text.trim().match(/^(\d+)\s*s$/);
  if (null !== alone) return Number(alone[1]);

  const parts = text.trim().split(':').map(Number);
  if (parts.length < 2 || 3 < parts.length || parts.some(part => !Number.isInteger(part) || part < 0)) return null;

  return parts.reduce((total, part) => total * 60 + part, 0);
};

type SegmentVisit = {effort: StravaSegmentEffort; count: number; rank: number | null};

const bestRank = (first: number | null, second: number | null): number | null =>
  null === first ? second : null === second ? first : Math.min(first, second);

/** An activity's efforts by segment: the fastest one, how many, and the best place among them. */
const visitsOf = (detail: StravaActivity): Map<string, SegmentVisit> => {
  const visits = new Map<string, SegmentVisit>();

  for (const effort of detail.segment_efforts ?? []) {
    const {segment, elapsed_time: time} = effort;
    // Strava ranks nobody on a segment flagged as hazardous.
    if (undefined === segment || !Number.isFinite(time) || segment.hazardous) continue;

    const id = String(segment.id);
    const before = visits.get(id);
    const fastest = undefined === before || (time as number) < (before.effort.elapsed_time as number);
    visits.set(id, {
      effort: fastest ? effort : (before as SegmentVisit).effort,
      count: (before?.count ?? 0) + 1,
      rank: bestRank(before?.rank ?? null, effort.kom_rank ?? null),
    });
  }

  return visits;
};

/** Whether an activity was read from Strava to the end before: its details and its segments are stored. */
const isActivityRead = async (athleteId: string, activityId: string): Promise<boolean> =>
  null !== (await redis().hget(athleteKey(athleteId, READ_ACTIVITIES), activityId));

/**
 * Notes what an activity's segment efforts say: new segments, a better time, a top 10 place, one
 * more try. Reading the same activity again changes nothing but a better time. Gives the segments
 * it changed.
 */
const foldEfforts = async (athleteId: string, detail: StravaActivity): Promise<StoredSegment[]> => {
  // Noted as read last, once its segments are stored: a call cut short reads it again.
  const readKey = athleteKey(athleteId, READ_ACTIVITIES);
  const firstRead = !(await isActivityRead(athleteId, detail.id));

  const visits = visitsOf(detail);
  if (0 === visits.size) {
    await redis().hset(readKey, {[detail.id]: 1});

    return [];
  }

  const segmentsKey = athleteKey(athleteId, SEGMENTS);
  const stored = unpackSegments(await redis().hmget<Record<string, unknown>>(segmentsKey, ...visits.keys()));
  const changed: Record<string, StoredSegment> = {};
  const due: Record<string, number> = {};

  for (const [id, {effort, count, rank}] of visits) {
    const before = stored[id] ?? null;
    const time = effort.elapsed_time as number;
    const improved = null === before || time < before.best;
    const tries = (before?.tries ?? 0) + (firstRead ? count : 0);
    const place = bestRank(before?.rank ?? null, rank);

    if (null !== before && !improved && tries === before.tries && place === before.rank) continue;

    const {segment} = effort;
    changed[id] = {
      id,
      name: segment?.name ?? before?.name ?? '',
      sport: segment?.activity_type ?? before?.sport ?? '',
      distance: segment?.distance ?? before?.distance ?? 0,
      grade: segment?.average_grade ?? before?.grade ?? 0,
      climb: segment?.climb_category ?? before?.climb ?? 0,
      start: segment?.start_latlng ?? before?.start ?? [],
      end: segment?.end_latlng ?? before?.end ?? [],
      city: segment?.city ?? before?.city ?? null,
      best: null === before || improved ? time : before.best,
      bestDate:
        null === before || improved
          ? String(effort.start_date_local ?? detail.start_date).slice(0, 10)
          : before.bestDate,
      bestActivity: null === before || improved ? detail.id : before.bestActivity,
      tries,
      rank: place,
      kom: before?.kom ?? null,
      komAt: before?.komAt ?? null,
      athletes: before?.athletes ?? null,
      efforts: before?.efforts ?? null,
    };
    // Never read: its turn follows its tries. Read already: a better time may have taken the
    // record, so it is read again first.
    if (null === (before?.komAt ?? null)) due[id] = firstDue(tries, place);
    else if (improved) due[id] = DUE_FIRST;
  }

  if (0 < Object.keys(changed).length) await redis().hset(segmentsKey, packSegments(changed));
  if (0 < Object.keys(due).length) await redis().hset(athleteKey(athleteId, DUE), due);
  await redis().hset(readKey, {[detail.id]: 1});

  return Object.values(changed);
};

/** Activities with details whose efforts were never read, newest first. */
const unreadActivities = async (athleteId: string): Promise<string[]> => {
  const details = (await redis().hkeys(athleteKey(athleteId, 'details'))).map(String);
  const read = new Set((await redis().hkeys(athleteKey(athleteId, READ_ACTIVITIES))).map(String));

  return details.filter(id => !read.has(id)).sort(newestFirst);
};

/** Whether an activity can have segment efforts: recorded outside, over some distance. One with no summary is asked for. */
const canHaveEfforts = (summary: StravaActivity | null | undefined): boolean =>
  null == summary ||
  (!summary.trainer && !summary.manual && 'VirtualRide' !== summary.sport_type && 0 < Number(summary.distance));

/**
 * Reads the segment efforts of activities stored before Statva kept them, a few per call: the
 * stored details hold no efforts, so each is read from Strava again. Those that cannot have any
 * (indoors, typed in by hand) are noted at once.
 */
const readOlderActivities = async (
  athleteId: string,
  deadline: number,
): Promise<{left: number; updated: StoredSegment[]; limited: boolean}> => {
  const pending = await unreadActivities(athleteId);
  let read = 0;
  let done = 0;
  const updated: StoredSegment[] = [];

  for (let start = 0; start < pending.length && read < ACTIVITIES_PER_CALL; start += SKIP_BATCH) {
    const ids = pending.slice(start, start + SKIP_BATCH);
    const summaries =
      (await redis().hmget<Record<string, StravaActivity | null>>(athleteKey(athleteId, 'activities'), ...ids)) ?? {};
    const without = ids.filter(id => !canHaveEfforts(summaries[id]));

    if (0 < without.length) {
      await redis().hset(athleteKey(athleteId, READ_ACTIVITIES), Object.fromEntries(without.map(id => [id, 1])));
      done += without.length;
    }

    for (const id of ids.filter(id => canHaveEfforts(summaries[id]))) {
      if (read >= ACTIVITIES_PER_CALL || deadline <= Date.now() || !canBackfill(await readUsage()))
        return {left: pending.length - done, updated, limited: false};

      const response = await stravaGet(athleteId, `activities/${id}`);
      if (429 === response.status) return {left: pending.length - done, updated, limited: true};
      // An activity Strava no longer has is not asked for again; one it cannot send now waits
      // for a later call.
      if (404 === response.status) await redis().hset(athleteKey(athleteId, READ_ACTIVITIES), {[id]: 1});
      else if (response.ok)
        updated.push(...(await foldEfforts(athleteId, await readStravaJson<StravaActivity>(response))));

      read++;
      if (response.ok || 404 === response.status) done++;
    }
  }

  return {left: pending.length - done, updated, limited: false};
};

type StravaSegment = {
  name?: string;
  xoms?: {kom?: string; qom?: string};
  athlete_count?: number;
  effort_count?: number;
  athlete_segment_stats?: {
    pr_elapsed_time?: number | null;
    pr_date?: string | null;
    pr_activity_id_str?: string | null;
    effort_count?: number;
  };
};

/** A stored segment with what Strava says of it now: the fastest time, and the rider's own best. */
const withRecord = (
  segment: StoredSegment,
  fresh: StravaSegment,
  record: 'kom' | 'qom',
  now: number,
): StoredSegment => {
  const stats = fresh.athlete_segment_stats ?? {};
  // Strava's own count of the rider's best is the one to trust, when it gives one.
  const best = Number.isFinite(stats.pr_elapsed_time) ? (stats.pr_elapsed_time as number) : segment.best;

  return {
    ...segment,
    name: fresh.name ?? segment.name,
    best,
    bestDate: best === stats.pr_elapsed_time && stats.pr_date ? stats.pr_date : segment.bestDate,
    bestActivity:
      best === stats.pr_elapsed_time && stats.pr_activity_id_str ? stats.pr_activity_id_str : segment.bestActivity,
    tries: stats.effort_count ?? segment.tries,
    kom: secondsOf(fresh.xoms?.[record]),
    komAt: now,
    athletes: fresh.athlete_count ?? null,
    efforts: fresh.effort_count ?? null,
  };
};

/** When to read a segment's fastest time again: sooner when the rider is close to it. */
const nextDue = ({best, kom}: StoredSegment, now: number): number =>
  now + (null !== kom && best <= kom * (1 + CLOSE_GAP) ? CLOSE_AGAIN_MS : FAR_AGAIN_MS);

/** The segments whose fastest time is due to be read, the most pressing first. */
const dueSegments = async (athleteId: string, now: number): Promise<string[]> =>
  Object.entries((await redis().hgetall<Record<string, number>>(athleteKey(athleteId, DUE))) ?? {})
    .filter(([, at]) => Number(at) <= now)
    .sort(([, first], [, second]) => Number(first) - Number(second))
    .map(([id]) => id);

type RecordsReport = Omit<SegmentsReport, 'activitiesLeft' | 'komsLeft'> & {left: number};

/** Reads the fastest time of the segments due for it, a few per call. */
const readRecords = async (athleteId: string, due: string[], now: number, deadline: number): Promise<RecordsReport> => {
  const dueKey = athleteKey(athleteId, DUE);
  const segmentsKey = athleteKey(athleteId, SEGMENTS);
  const ids = due.slice(0, KOMS_PER_CALL);
  if (0 === ids.length) return {left: 0, changed: false, limited: false, updated: [], gone: []};

  const profile = await redis().get<{sex?: string}>(athleteKey(athleteId, 'profile'));
  const record = 'F' === profile?.sex ? 'qom' : 'kom';
  const stored = unpackSegments(await redis().hmget<Record<string, unknown>>(segmentsKey, ...ids));
  const updated: StoredSegment[] = [];
  const gone: string[] = [];
  let done = 0;
  const report = (limited: boolean): RecordsReport => ({
    left: due.length - done,
    changed: 0 < done,
    limited,
    updated,
    gone,
  });

  for (const id of ids) {
    const segment = stored[id] ?? null;
    if (null === segment) {
      await redis().hdel(dueKey, id);
      done++;
      continue;
    }
    if (deadline <= Date.now() || !canBackfill(await readUsage())) return report(false);

    const response = await stravaGet(athleteId, `segments/${id}`);
    if (429 === response.status) return report(true);

    if (404 === response.status) {
      // A segment its maker deleted.
      await redis().hdel(segmentsKey, id);
      await redis().hdel(dueKey, id);
      gone.push(id);
    } else if (response.ok) {
      const fresh = withRecord(segment, await readStravaJson<StravaSegment>(response), record, now);
      await redis().hset(segmentsKey, {[id]: packSegment(fresh)});
      await redis().hset(dueKey, {[id]: nextDue(fresh, now)});
      updated.push(fresh);
    } else {
      // Strava could not say now: asked again tomorrow.
      await redis().hset(dueKey, {[id]: now + DAY_MS});
    }
    done++;
  }

  return report(false);
};

/** Puts the segments never read in their reading order, once: those noted before there was one. */
const orderOnce = async (athleteId: string): Promise<void> => {
  const syncKey = athleteKey(athleteId, 'sync');
  if (ORDER === Number(await redis().hget(syncKey, ORDER_FIELD))) return;

  const segments = Object.values(
    unpackSegments(await redis().hgetall<Record<string, unknown>>(athleteKey(athleteId, SEGMENTS))),
  );
  const due = Object.fromEntries(
    segments.filter(({komAt}) => null === komAt).map(({id, tries, rank}) => [id, firstDue(tries, rank)]),
  );

  if (0 < Object.keys(due).length) await redis().hset(athleteKey(athleteId, DUE), due);
  await redis().hset(syncKey, {[ORDER_FIELD]: ORDER});
};

/**
 * Fills in the KOM hunt, a little per call, while the shared rate limit has room and until the
 * deadline (a clock time): the efforts of older activities first, then the fastest times of the
 * segments found.
 */
const backfillSegments = async (
  athleteId: string,
  now = Date.now(),
  deadline = Date.now() + CALL_MS,
): Promise<SegmentsReport> => {
  await orderOnce(athleteId);
  const activities = await readOlderActivities(athleteId, deadline);
  const due = await dueSegments(athleteId, now);
  const records: RecordsReport = activities.limited
    ? {left: due.length, changed: false, limited: true, updated: [], gone: []}
    : await readRecords(athleteId, due, now, deadline);

  return {
    activitiesLeft: activities.left,
    komsLeft: records.left,
    changed: 0 < activities.updated.length || records.changed,
    limited: activities.limited || records.limited,
    // A segment changed twice in the call: the last one says it all.
    updated: Object.values(
      Object.fromEntries([...activities.updated, ...records.updated].map(segment => [segment.id, segment])),
    ).filter(({id}) => !records.gone.includes(id)),
    gone: records.gone,
  };
};

export {
  backfillSegments,
  CALL_MS,
  foldEfforts,
  isActivityRead,
  packSegment,
  READ_ACTIVITIES,
  DUE as SEGMENTS_DUE,
  secondsOf,
  SEGMENTS,
  unpackSegment,
  unpackSegments,
};
export type {SegmentsReport, StoredSegment};
