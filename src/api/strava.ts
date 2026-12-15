import type {ClubRide} from '../models/club';
import type {CopyChoice, CopyResult, MergeChoice, MergeResult, PendingMerge} from '../models/merge';
import type {ActivityStreams} from '../models/stops';
import type {Segment} from '../models/segments';
import {Athlete, Comment, DetailedActivity} from '../models/strava';
import {decodePolyline} from '../models/util';
import {call, readJson} from './http';

/** Thrown when the server says nobody is logged in, so the app can show the login screen. */
class NotLoggedInError extends Error {}

const getJson = async <T>(url: string): Promise<T> => {
  const response = await call(url);

  if (401 === response.status) throw new NotLoggedInError('Not logged in');
  if (!response.ok) {
    const body = await response.json().catch(() => ({}));
    throw new Error(`Strava API ${response.status}: ${body.message ?? body.error ?? response.statusText}`);
  }

  return await readJson<T>(response);
};

// Strava is only ever called through the server, which holds the tokens.
const strava = <T>(path: string, params: Record<string, number | string> = {}): Promise<T> => {
  const query = new URLSearchParams({path});
  Object.entries(params).forEach(([key, value]) => query.set(key, String(value)));

  return getJson<T>(`/api/strava?${query}`);
};

const fetchAthlete = (): Promise<Athlete> => strava<Athlete>('athlete');

// detailIds: the activities whose details the call stored, for the app to fetch those alone.
type SyncReport = {added: number; historyDone: boolean; detailIds: string[]; limited: boolean};
// segments: how the KOM hunt's fill stands (activities and fastest times still to read), null
// when the call stopped before it. updated and gone: what it changed in the list of segments, for the
// app to put in rather than load the list again.
type SegmentsProgress = {
  activitiesLeft: number;
  komsLeft: number;
  changed: boolean;
  limited: boolean;
  updated: Segment[];
  gone: string[];
};
type BackfillReport = {
  detailIds: string[];
  detailsMissing: number;
  powerFetched: number;
  segments: SegmentsProgress | null;
  limited: boolean;
};

const post = async <T>(url: string): Promise<T> => {
  const response = await call(url, {method: 'POST'});

  if (401 === response.status) throw new NotLoggedInError('Not logged in');
  if (!response.ok) throw new Error(`${url} ${response.status}`);

  return await readJson<T>(response);
};

/** Asks the server to bring the stored activities up to date with Strava. */
const syncActivities = (): Promise<SyncReport> => post<SyncReport>('/api/sync');

/** Asks the server to fill in the details and power data of a few older activities. Slow. */
const backfillActivities = (): Promise<BackfillReport> => post<BackfillReport>('/api/sync?step=backfill');

/** Thrown when Strava refuses a change: the rider logged in before Statva asked for write access. */
class NoWriteAccessError extends Error {}
// Strava answered but kept the text as it was, as it may for a field apps cannot write.
class IgnoredByStravaError extends Error {}

type ActivityNote = 'description' | 'private_note';

/** Changes an activity on Strava (and in Statva). */
type ActivityChange = {name: string} | {gear_id: string} | Partial<Record<ActivityNote, string>>;

const changeActivity = async (id: string, change: ActivityChange): Promise<void> => {
  const response = await call(`/api/activity?id=${id}`, {
    method: 'PUT',
    headers: {'Content-Type': 'application/json'},
    body: JSON.stringify(change),
  });

  if (401 === response.status) throw new NotLoggedInError('Not logged in');
  if (403 === response.status) throw new NoWriteAccessError('No write access');
  if (422 === response.status) throw new IgnoredByStravaError('Strava kept it as it was');
  if (!response.ok) throw new Error(`Changing the activity failed: ${response.status}`);
};

const renameActivity = (id: string, name: string): Promise<void> => changeActivity(id, {name});

/** Moves an activity to other gear on Strava, or takes it off with "none". */
const setActivityGear = (id: string, gearId: string): Promise<void> => changeActivity(id, {gear_id: gearId});

/** Changes an activity's description or private note on Strava. */
const setActivityNote = (id: string, note: ActivityNote, text: string): Promise<void> =>
  changeActivity(id, {[note]: text});

/** Thrown when a merge or a copy cannot be made (parts overlap, Strava refused it): the server says why. */
class UploadRefusedError extends Error {}

// A merge Strava refused answers 409 with what it keeps for a retry: an answer, not a failure.
const sendUpload = async <T>(url: string, body: unknown = {}, keptWhenRefused = false): Promise<T> => {
  const response = await call(url, {
    method: 'POST',
    headers: {'Content-Type': 'application/json'},
    body: JSON.stringify(body),
  });
  const answer = await response.json().catch(() => ({}));

  if (401 === response.status) throw new NotLoggedInError('Not logged in');
  if (403 === response.status) throw new NoWriteAccessError('No write access');
  if (response.ok || (keptWhenRefused && 409 === response.status)) return answer as T;
  throw new UploadRefusedError(answer.error ?? `Uploading failed: ${response.status}`);
};

const sendMerge = (body: unknown): Promise<MergeResult> =>
  sendUpload<MergeResult>('/api/activity?action=merge', body, true);

/**
 * Copies a ride to another day and time, with the gear and commute flag chosen (today at its own
 * time, with its own gear and flag, by default), on Strava and in Statva.
 */
const copyActivity = (id: string, {date, time, gearId, commute}: CopyChoice = {}): Promise<CopyResult> =>
  sendUpload<CopyResult>(`/api/activity?action=copy&id=${id}`, {date, time, gear_id: gearId, commute});

/** Merges activities into a new one on Strava, with the name, gear and commute flag chosen. */
const mergeActivities = ({ids, name, gearId, commute}: MergeChoice): Promise<MergeResult> =>
  sendMerge({ids, name, gear_id: gearId, commute});

/** Uploads the merge Strava refused again, once its parts are deleted. */
const retryMerge = (): Promise<MergeResult> => sendMerge({retry: true});

/** The merge Strava refused, waiting for its parts to be deleted, or null. */
const fetchPendingMerge = async (): Promise<PendingMerge | null> =>
  (await getJson<{pending: PendingMerge | null}>('/api/activity?action=merge')).pending;

const discardMerge = async (): Promise<void> => {
  await call('/api/activity?action=merge', {method: 'DELETE'});
};

/** The club's calendar, from its team on pedalons.fr. */
const fetchClubCalendar = (): Promise<{rides: ClubRide[]; complete: boolean}> => getJson('/api/club');

/** Asks the server to fetch one activity from Strava again and store it. */
const refreshActivity = (id: string): Promise<DetailedActivity> => post<DetailedActivity>(`/api/activity?id=${id}`);

/**
 * An activity's recorded points: times, positions, whether the rider was moving and the heart
 * rate, for its stops and its time in each heart rate zone.
 */
const fetchActivityStreams = (id: string): Promise<ActivityStreams> =>
  strava<ActivityStreams>(`activities/${id}/streams`, {keys: 'time,latlng,moving,heartrate', key_by_type: 'true'});

// Where the photo was taken, when it says: [latitude, longitude].
type ActivityPhoto = {
  unique_id: string;
  urls: Record<string, string>;
  caption?: string;
  location?: [number, number] | null;
};

/** Every photo of an activity (the details only hold the main one), at about 1000 px. */
/** An activity's comments, oldest first. Strava lets apps read them, not write them. */
const fetchActivityComments = (id: string): Promise<Comment[]> =>
  strava<Comment[]>(`activities/${id}/comments`, {page_size: 100});

/** A segment's shape, as points ([latitude, longitude]): one Strava read, asked for when it is picked on the map. */
const fetchSegmentShape = async (id: string): Promise<number[][]> =>
  decodePolyline((await strava<{map?: {polyline?: string | null}}>(`segments/${id}`)).map?.polyline ?? '');

const fetchActivityPhotos = (id: string): Promise<ActivityPhoto[]> =>
  strava<ActivityPhoto[]>(`activities/${id}/photos`, {size: 1000, photo_sources: 'true'});

export {
  backfillActivities,
  copyActivity,
  discardMerge,
  fetchPendingMerge,
  mergeActivities,
  UploadRefusedError,
  retryMerge,
  NoWriteAccessError,
  renameActivity,
  setActivityGear,
  setActivityNote,
  fetchClubCalendar,
  IgnoredByStravaError,
  fetchActivityComments,
  fetchActivityPhotos,
  fetchActivityStreams,
  fetchAthlete,
  fetchSegmentShape,
  getJson,
  NotLoggedInError,
  refreshActivity,
  syncActivities,
};
export type {ActivityNote, ActivityPhoto, BackfillReport, SegmentsProgress, SyncReport};
