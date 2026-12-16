import {isDeepStrictEqual} from 'node:util';
import {StravaActivity} from './activities.js';
import {athleteKey} from './keys.js';
import {redis} from './redis.js';
import {withStringIds} from './strava-ids.js';

/**
 * When each stored activity and each activity's details last changed, so a browser that keeps
 * them reads only what is new to it: the whole of both weighs several MB, and the store's
 * bandwidth is capped. Beside `activities` sits `activities-changed`: the time (in ms) of the last
 * change by activity id, also of those removed. The same for `details`. Everything that writes
 * the two goes through here.
 */

const CHANGING_NAMES = ['activities', 'details'];
const changedName = (name: string): string => `${name}-changed`;
const CHANGED_NAMES = CHANGING_NAMES.map(changedName);
// In the same hash, when everything changed at once: whoever read before that reads it all again.
const ALL = 'all';
// A change is stored a moment after the time it is noted under, perhaps by another server whose
// clock is a little off: what changed shortly before a read is sent again with the next one.
const MARGIN_MS = 60_000;

/**
 * What changed since a read: the entries by id, null for those gone, and the time to ask from next.
 * whole: too much changed for one answer, everything is to be read again.
 */
type Changes = {at: number; whole: boolean; entries: Record<string, unknown>};

const marks = (fields: string[]): Record<string, number> => {
  const now = Date.now();

  return Object.fromEntries(fields.map(field => [field, now]));
};

/** Stores activities or details, and notes that they changed, in one step. */
const saveEntries = async (athleteId: string, name: string, entries: Record<string, unknown>): Promise<void> => {
  const ids = Object.keys(entries);
  if (0 === ids.length) return;

  await redis()
    .multi()
    .hset(athleteKey(athleteId, name), entries)
    .hset(athleteKey(athleteId, changedName(name)), marks(ids))
    .exec();
};

/** The same, leaving out the entries already stored as they are. */
const saveChangedEntries = async (
  athleteId: string,
  name: string,
  entries: Record<string, StravaActivity>,
): Promise<void> => {
  const ids = Object.keys(entries);
  if (0 === ids.length) return;

  const stored = (await redis().hmget<Record<string, unknown>>(athleteKey(athleteId, name), ...ids)) ?? {};
  // As the store gives them back: fields without a value are not kept.
  const isStored = (id: string): boolean =>
    isDeepStrictEqual(withStringIds(stored[id] ?? null), JSON.parse(JSON.stringify(entries[id])));

  await saveEntries(athleteId, name, Object.fromEntries(Object.entries(entries).filter(([id]) => !isStored(id))));
};

/** Removes activities or details, and notes that they are gone, in one step. */
const removeEntries = async (athleteId: string, name: string, ids: string[]): Promise<void> => {
  if (0 === ids.length) return;

  await redis()
    .multi()
    .hdel(athleteKey(athleteId, name), ...ids)
    .hset(athleteKey(athleteId, changedName(name)), marks(ids))
    .exec();
};

/** Has every browser read everything again: a history about to be paged in from the start. */
const markAllChanged = async (athleteId: string): Promise<void> => {
  for (const name of CHANGED_NAMES) await redis().hset(athleteKey(athleteId, name), marks([ALL]));
};

/** What changed since a read, at most that many entries. */
const changesSince = async (athleteId: string, name: string, since: number, most: number): Promise<Changes> => {
  const at = Date.now();
  const changed = (await redis().hgetall<Record<string, number>>(athleteKey(athleteId, changedName(name)))) ?? {};
  const ids = Object.keys(changed).filter(id => Number(changed[id]) > since - MARGIN_MS);

  if (ids.includes(ALL) || ids.length > most) return {at, whole: true, entries: {}};
  if (0 === ids.length) return {at, whole: false, entries: {}};

  const stored = (await redis().hmget<Record<string, unknown>>(athleteKey(athleteId, name), ...ids)) ?? {};

  return {at, whole: false, entries: withStringIds(Object.fromEntries(ids.map(id => [id, stored[id] ?? null])))};
};

export {CHANGED_NAMES, CHANGING_NAMES, changesSince, markAllChanged, removeEntries, saveChangedEntries, saveEntries};
