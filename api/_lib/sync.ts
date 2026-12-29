import {cleanDetail, cleanSummary, isStatvaUpload, StravaActivity, summaryOf} from './activities.js';
import {canBackfill, RateLimitedError, readUsage} from './budget.js';
import {CHANGED_NAMES, markAllChanged, removeEntries, saveChangedEntries, saveEntries} from './changes.js';
import {athleteKey} from './keys.js';
import {analysePower, PowerAnalysis, PowerStreams} from './power.js';
import {redis} from './redis.js';
import {RideRule, ruleUpdate, RuledActivity} from './rules.js';
import {
  backfillSegments,
  CALL_MS,
  foldEfforts,
  READ_ACTIVITIES,
  SEGMENTS,
  SEGMENTS_DUE,
  SegmentsReport,
} from './segments.js';
import {stravaGet, stravaPut} from './strava.js';
import {newestFirst, readStravaJson, withStringIds} from './strava-ids.js';

const PAGE_SIZE = 200;
// Kept small so one call stays well inside a function's time limit.
const HISTORY_PAGES_PER_CALL = 3;
const DETAILS_PER_CALL = 10;
const POWER_PER_CALL = 10;
// Stored details read at once to find which need a normalized power.
const POWER_BATCH = 50;
// Activities uploaded late (a watch synced days later) or edited are caught by looking a month
// back from the newest one known: still a single call, as a month fits in one page.
const OVERLAP_SECONDS = 30 * 86400;

// Everything Statva keeps for a rider. These are only written by the server; power lists the
// activities whose normalized power has been worked out (0 for those without power data), and
// club the calendar read from the club's website, segments the segments ridden, for the KOM hunt.
const SERVER_NAMES = ['activities', 'details', 'sync', 'power', 'club', SEGMENTS];
// places: the rider's place on a segment, as Strava's own segment page says it (apps get none
// beyond the top 10), noted from there.
const RIDER_NAMES = ['events', 'labels', 'ftp_tests', 'expenses', 'settings', 'places'];
// Data from features that are gone, still removed when a rider disconnects.
const RETIRED_NAMES = ['check_ins'];
// Server data the browser never reads directly: a merge waiting for its parts to be deleted, with
// its file, the rider's Strava profile, served by /api/strava when Strava does not answer, and the
// shared rides they bookmarked, served by /api/activity, and the KOM hunt's bookkeeping (the
// activities whose efforts were read, when each segment's fastest time is due), and when each
// activity last changed.
const PRIVATE_NAMES = ['merge', 'profile', 'ride-bookmarks', READ_ACTIVITIES, SEGMENTS_DUE, ...CHANGED_NAMES];

type SyncState = {nextPage: number; historyDone: boolean; newestStart: number};
// What a sync brought in, quickly: new activities and their details (detailIds).
type SyncReport = {added: number; historyDone: boolean; detailIds: string[]; limited: boolean};
// What a backfill filled in, slowly: details and power data of older activities, then the KOM
// hunt's segments.
type BackfillReport = {
  detailIds: string[];
  detailsMissing: number;
  powerFetched: number;
  // Null when the call stopped before reaching the segments.
  segments: SegmentsReport | null;
  limited: boolean;
};

/** Removes activities from what Statva stores: gone from Strava, or parts of a merge the rider deletes there next. */
const forgetActivities = async (athleteId: string, ids: string[]): Promise<void> => {
  for (const name of ['activities', 'details']) await removeEntries(athleteId, name, ids);
  await redis().hdel(athleteKey(athleteId, 'power'), ...ids);
};

const startOf = ({start_date}: StravaActivity): number => Math.floor(new Date(start_date).getTime() / 1000);

const listPage = async (athleteId: string, params: Record<string, number>): Promise<StravaActivity[]> => {
  const query = new URLSearchParams(Object.entries(params).map(([key, value]) => [key, String(value)]));
  const response = await stravaGet(athleteId, 'athlete/activities', query);

  if (429 === response.status) throw new RateLimitedError('Strava rate limit reached');
  if (!response.ok) throw new Error(`Strava listed activities with ${response.status}`);

  return await readStravaJson<StravaActivity[]>(response);
};

/** Every sync lists the last month again: only what changed on Strava since is stored. */
const storeSummaries = async (athleteId: string, activities: StravaActivity[]): Promise<void> =>
  await saveChangedEntries(
    athleteId,
    'activities',
    Object.fromEntries(activities.map(activity => [activity.id, cleanSummary(activity)])),
  );

/**
 * What the power data of an activity recorded with a power meter says (normalized power,
 * best efforts, time per power band, heart rate drift), from its data streams: one more
 * read. Estimated power is left out, as Sauce does.
 */
const powerOf = async (athleteId: string, detail: StravaActivity): Promise<PowerAnalysis | null> => {
  // Rides only: a run's power (an Apple Watch's, say) is no cycling effort.
  const sport = String(detail.sport_type ?? '');
  const pedalled = sport.includes('Ride') || 'Velomobile' === sport || 'Handcycle' === sport;
  if (!detail.device_watts || !pedalled) return null;

  const query = new URLSearchParams({keys: 'time,watts,moving,cadence,distance,heartrate', key_by_type: 'true'});
  const response = await stravaGet(athleteId, `activities/${detail.id}/streams`, query);

  if (429 === response.status) throw new RateLimitedError('Strava rate limit reached');
  if (!response.ok) return null;

  const streams = (await response.json()) as Record<string, {data: unknown[]}>;
  const data = Object.fromEntries(
    Object.entries(streams).map(([key, {data: values}]) => [key, values]),
  ) as Partial<PowerStreams>;

  return undefined === data.time || undefined === data.watts
    ? null
    : analysePower(data as PowerStreams, Boolean(detail.trainer));
};

/** Stores an activity's details with what its power data says, and notes that it has been worked out. */
const storeDetail = async (athleteId: string, detail: StravaActivity, power: PowerAnalysis | null): Promise<void> => {
  const withPower = {
    ...detail,
    normalized_power: power?.normalizedPower ?? null,
    power_curve: power?.curve ?? null,
    power_histogram: power?.histogram ?? null,
    heart_rate_drift: power?.heartRateDrift ?? null,
  };

  await saveEntries(athleteId, 'details', {[detail.id]: cleanDetail(withPower)});
  await redis().hset(athleteKey(athleteId, 'power'), {[detail.id]: power?.normalizedPower ?? 0});
};

/**
 * Fetches one activity's details and stores them with its summary. An activity Strava no
 * longer has is removed, which also makes a forged webhook harmless: nothing is deleted
 * unless Strava itself says the activity is gone.
 */
const refreshActivity = async (athleteId: string, activityId: string): Promise<StravaActivity | null> => {
  const response = await stravaGet(athleteId, `activities/${activityId}`);

  if (404 === response.status) {
    await forgetActivities(athleteId, [activityId]);

    return null;
  }
  if (429 === response.status) throw new RateLimitedError('Strava rate limit reached');
  if (!response.ok) throw new Error(`Strava sent activity ${activityId} with ${response.status}`);

  const detail = await readStravaJson<StravaActivity>(response);
  // Strava also shows other riders' public activities: only the rider's own are kept.
  if (undefined !== detail.athlete && detail.athlete.id !== athleteId) return null;
  await saveEntries(athleteId, 'activities', {[activityId]: summaryOf(detail)});
  await storeDetail(athleteId, detail, await powerOf(athleteId, detail));
  await foldEfforts(athleteId, detail);

  return detail;
};

/** Ids with a summary but no details yet, newest first (Strava ids grow over time). */
const missingDetails = async (athleteId: string): Promise<string[]> => {
  // The client parses replies as JSON, so numeric field names come back as numbers.
  const summaries = new Set((await redis().hkeys(athleteKey(athleteId, 'activities'))).map(String));
  const details = new Set((await redis().hkeys(athleteKey(athleteId, 'details'))).map(String));

  return [...summaries].filter(id => !details.has(id)).sort(newestFirst);
};

/** Ids with details but no normalized power worked out yet, newest first. */
const missingPower = async (athleteId: string): Promise<string[]> => {
  const details = (await redis().hkeys(athleteKey(athleteId, 'details'))).map(String);
  const done = new Set((await redis().hkeys(athleteKey(athleteId, 'power'))).map(String));

  return details.filter(id => !done.has(id)).sort(newestFirst);
};

/**
 * Works out the normalized power of activities stored before Statva did, a few per call.
 * Those without a power meter are noted at once, without asking Strava anything.
 */
const backfillPower = async (athleteId: string): Promise<{ids: string[]; limited: boolean}> => {
  const pending = await missingPower(athleteId);
  const filled: string[] = [];
  let fetched = 0;

  for (let start = 0; start < pending.length && fetched < POWER_PER_CALL; start += POWER_BATCH) {
    const ids = pending.slice(start, start + POWER_BATCH);
    const details = withStringIds(
      (await redis().hmget<Record<string, StravaActivity | null>>(athleteKey(athleteId, 'details'), ...ids)) ?? {},
    );
    const withoutPower = ids.filter(id => !details[id]?.device_watts);

    if (0 < withoutPower.length)
      await redis().hset(athleteKey(athleteId, 'power'), Object.fromEntries(withoutPower.map(id => [id, 0])));

    for (const id of ids.filter(id => details[id]?.device_watts)) {
      if (fetched >= POWER_PER_CALL || !canBackfill(await readUsage())) return {ids: filled, limited: false};

      try {
        const detail = details[id] as StravaActivity;
        await storeDetail(athleteId, detail, await powerOf(athleteId, detail));
        filled.push(id);
        fetched++;
      } catch (error) {
        if (!(error instanceof RateLimitedError)) throw error;

        return {ids: filled, limited: true};
      }
    }
  }

  return {ids: filled, limited: false};
};

type ChangeResult = 'changed' | 'denied' | 'ignored';

// Strava may tidy spaces and line breaks; only a text that comes back different was dropped.
const sameText = (sent: unknown, received: unknown): boolean =>
  String(sent ?? '')
    .replace(/\s+/g, ' ')
    .trim() ===
  String(received ?? '')
    .replace(/\s+/g, ' ')
    .trim();

/**
 * Changes an activity on Strava and in the stored copies, without reading it again.
 * "denied" when Strava refused, which it does without write access (riders who logged in
 * before Statva asked for it). "ignored" when Strava answered but kept a field as it was,
 * as it does for some apps cannot change (the commute flag): the fields it took are stored,
 * not that one.
 */
const changeActivity = async (
  athleteId: string,
  activityId: string,
  update: Record<string, unknown>,
): Promise<ChangeResult> => {
  const response = await stravaPut(athleteId, `activities/${activityId}`, update);
  if (!response.ok) return 'denied';

  // What Strava kept as it was, comparing its answer with what was sent: texts loosely,
  // flags exactly. Only what it took is stored, so Statva never shows what Strava does not have.
  const changed = await readStravaJson<Record<string, unknown>>(response).catch(() => null);
  // A text missing from the answer was kept too; a flag only when the answer has it.
  const kept = (key: string): boolean =>
    null !== changed &&
    (['name', 'description', 'private_note'].includes(key)
      ? !sameText(update[key], changed[key])
      : ['commute', 'visibility'].includes(key) && key in changed && update[key] !== changed[key]);
  const taken = Object.fromEntries(Object.entries(update).filter(([key]) => !kept(key)));

  // Strava takes "none" to take the gear off, and stores no gear as null. Only the rider sees
  // an activity whose visibility is only_me: Strava's private flag.
  const storedUpdate = {
    ...taken,
    ...('none' === taken.gear_id ? {gear_id: null} : {}),
    ...('visibility' in taken ? {private: 'only_me' === taken.visibility} : {}),
  };
  if (0 < Object.keys(taken).length) {
    for (const name of ['activities', 'details']) {
      const stored = await redis().hget<StravaActivity>(athleteKey(athleteId, name), activityId);
      if (null !== stored)
        await saveEntries(athleteId, name, {[activityId]: {...withStringIds(stored), ...storedUpdate}});
    }
  }

  return Object.keys(taken).length < Object.keys(update).length ? 'ignored' : 'changed';
};

/**
 * Applies the rider's ride rules to an activity that has just landed (the webhook's create
 * event, or a sync bringing it in): names it, flags it as a commute, puts it on the bike.
 * Only then, so a change the rider makes on Strava later is never undone. Without write
 * access (logged in before Statva asked for it), nothing changes. What Statva uploaded (a merge,
 * a copy) is left as the rider set it up.
 */
const applyRideRules = async (athleteId: string, detail: StravaActivity | null): Promise<void> => {
  if (null === detail || isStatvaUpload(detail)) return;

  const rules = (await redis().hget<RideRule[]>(athleteKey(athleteId, 'settings'), 'rideRules')) ?? [];
  const update = ruleUpdate(detail as unknown as RuledActivity, rules);

  if (null === update) return;

  await changeActivity(athleteId, detail.id, update);
};

/**
 * Brings a rider's stored activities up to date, quickly: the first calls page through the
 * whole history, a few pages at a time; after that one call fetches what is new, and the
 * details of the activities that are new. Older details and power data are left to the
 * backfill, so a refresh never waits for them.
 */
const syncActivities = async (athleteId: string): Promise<SyncReport> => {
  const stored = await redis().hgetall<Partial<SyncState>>(athleteKey(athleteId, 'sync'));
  const state: SyncState = {nextPage: 1, historyDone: false, newestStart: 0, ...stored};
  if (null === stored) await markAllChanged(athleteId);
  // The client parses replies as JSON, so numeric field names come back as numbers.
  const known = new Set((await redis().hkeys(athleteKey(athleteId, 'activities'))).map(String));
  const listed: StravaActivity[] = [];
  let limited = false;

  try {
    if (state.historyDone) {
      const recent = await listPage(athleteId, {after: state.newestStart - OVERLAP_SECONDS, per_page: PAGE_SIZE});
      await storeSummaries(athleteId, recent);
      listed.push(...recent);
      state.newestStart = Math.max(state.newestStart, ...recent.map(startOf));
    } else {
      for (let call = 0; call < HISTORY_PAGES_PER_CALL && !state.historyDone; call++) {
        const page = await listPage(athleteId, {page: state.nextPage, per_page: PAGE_SIZE});
        await storeSummaries(athleteId, page);
        listed.push(...page);
        state.newestStart = Math.max(state.newestStart, ...page.map(startOf));

        if (page.length < PAGE_SIZE) state.historyDone = true;
        else state.nextPage++;
      }
    }
  } catch (error) {
    if (!(error instanceof RateLimitedError)) throw error;
    limited = true;
  }

  await redis().hset(athleteKey(athleteId, 'sync'), state);

  // The new activities, newest first, get their details now: they are the ones on screen.
  const added = listed.filter(({id}) => !known.has(id)).sort((first, second) => newestFirst(first.id, second.id));
  const detailIds: string[] = [];

  for (const {id} of added.slice(0, DETAILS_PER_CALL)) {
    if (limited) break;

    try {
      const detail = await refreshActivity(athleteId, id);
      // While the history pages in, nothing is new to the rider: rules are for rides just done.
      if (stored?.historyDone) await applyRideRules(athleteId, detail);
      detailIds.push(id);
    } catch (error) {
      if (!(error instanceof RateLimitedError)) throw error;
      limited = true;
    }
  }

  return {added: added.length, historyDone: state.historyDone, detailIds, limited};
};

/**
 * Fills in what older activities still lack, a few per call, while the shared rate limit
 * has room: their details first, newest first, then their power data, then the segments of the
 * KOM hunt.
 */
const backfillActivities = async (athleteId: string): Promise<BackfillReport> => {
  // The whole call, details and power included, stops reading in time for its function's limit.
  const deadline = Date.now() + CALL_MS;
  const missing = await missingDetails(athleteId);
  const detailIds: string[] = [];
  let limited = false;

  for (const activityId of missing.slice(0, DETAILS_PER_CALL)) {
    if (limited || !canBackfill(await readUsage())) break;

    try {
      await refreshActivity(athleteId, activityId);
      detailIds.push(activityId);
    } catch (error) {
      if (!(error instanceof RateLimitedError)) throw error;
      limited = true;
    }
  }

  // Normalized power for activities stored before Statva worked it out, with what room is left.
  const power = limited ? {ids: [], limited: false} : await backfillPower(athleteId);
  const segments = limited || power.limited ? null : await backfillSegments(athleteId, Date.now(), deadline);

  return {
    detailIds: [...detailIds, ...power.ids],
    detailsMissing: missing.length - detailIds.length,
    powerFetched: power.ids.length,
    segments,
    limited: limited || power.limited || Boolean(segments?.limited),
  };
};

/** Removes everything Statva holds for a rider, as Strava requires once they disconnect. */
const forgetAthlete = async (athleteId: string): Promise<void> => {
  await redis().del(
    ...[...SERVER_NAMES, ...RIDER_NAMES, ...RETIRED_NAMES, ...PRIVATE_NAMES].map(name => athleteKey(athleteId, name)),
  );
};

export {
  applyRideRules,
  backfillActivities,
  changeActivity,
  forgetActivities,
  forgetAthlete,
  refreshActivity,
  RIDER_NAMES,
  SERVER_NAMES,
  syncActivities,
};
export type {BackfillReport, SyncReport};
