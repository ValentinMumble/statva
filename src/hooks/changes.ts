import {Changes} from '../api';
import {getFetcher} from './useFetcher';

type ChangingName = 'activities' | 'details';

const fetchChanges = getFetcher<Changes<unknown>>('activities.changes');

// When the whole list, and the whole of the details, were last known to be up to date, as the
// server says it: null until they have been read once. Kept in this browser with the data.
const readAt: Record<ChangingName, number | null> = {activities: null, details: null};

/**
 * What changed since this browser read everything, by id, null for what is gone. Null when
 * everything has to be read again: nothing kept, or too much changed.
 */
const readChanges = async <T>(name: ChangingName): Promise<Record<string, T | null> | null> => {
  const since = readAt[name];
  if (null === since) return null;

  const {at, whole, entries} = (await fetchChanges(name, since)) as Changes<T>;
  if (whole) return null;
  readAt[name] = at;

  return entries;
};

/** The entries with the changes in: newer copies in place, those gone left out. */
const withChanges = <T>(entries: Record<string, T>, changes: Record<string, T | null>): Record<string, T> =>
  Object.fromEntries(
    Object.entries({...entries, ...changes}).filter((entry): entry is [string, T] => null !== entry[1]),
  );

export {readAt, readChanges, withChanges};
export type {ChangingName};
