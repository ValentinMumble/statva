// Strava objects are large and loosely typed here: only the fields Statva touches are named.
// A segment effort as a detailed activity lists it: the time, the place when in the top 10, and
// the segment ridden.
type StravaSegmentEffort = {
  kom_rank?: number | null;
  elapsed_time?: number;
  start_date_local?: string;
  segment?: {
    id: string;
    name?: string;
    activity_type?: string;
    distance?: number;
    average_grade?: number;
    climb_category?: number;
    start_latlng?: number[];
    end_latlng?: number[];
    city?: string | null;
    hazardous?: boolean;
  };
};

type StravaActivity = {
  id: string;
  start_date: string;
  segment_efforts?: StravaSegmentEffort[];
  map?: {id?: string; summary_polyline?: string; polyline?: string};
  [field: string]: unknown;
};

// Heavy fields of a detailed activity that nothing in Statva reads.
const DROPPED_FROM_DETAILS = ['splits_metric', 'splits_standard', 'laps', 'similar_activities', 'stats_visibility'];

// What a summary keeps out: the long lists and the full-resolution track.
const DROPPED_FROM_SUMMARY = [
  ...DROPPED_FROM_DETAILS,
  'segment_efforts',
  'best_efforts',
  'description',
  'private_note',
  'photos',
];

const without = (activity: StravaActivity, fields: string[]): StravaActivity =>
  Object.fromEntries(Object.entries(activity).filter(([field]) => !fields.includes(field))) as StravaActivity;

/** A detailed activity as stored: segment efforts cut down to the KOM rank, the rest as Strava sends it. */
const cleanDetail = (activity: StravaActivity): StravaActivity => ({
  ...without(activity, DROPPED_FROM_DETAILS),
  segment_efforts: (activity.segment_efforts ?? []).map(({kom_rank}) => ({kom_rank: kom_rank ?? null})),
});

/** The list entry for an activity, from a detailed one (the webhook only gets details). */
const summaryOf = (activity: StravaActivity): StravaActivity => {
  const summary = without(activity, DROPPED_FROM_SUMMARY);

  return undefined === activity.map
    ? summary
    : {...summary, map: {id: activity.map.id, summary_polyline: activity.map.summary_polyline}};
};

// Activities Statva uploaded (a merge, a copy): the ride rules leave them alone, their name, gear
// and commute flag are chosen already.
const UPLOAD_EXTERNAL_ID_PREFIX = 'statva-';

const isStatvaUpload = (activity: StravaActivity): boolean =>
  String(activity.external_id ?? '').startsWith(UPLOAD_EXTERNAL_ID_PREFIX);

export {cleanDetail, isStatvaUpload, summaryOf, UPLOAD_EXTERNAL_ID_PREFIX};
export type {StravaActivity, StravaSegmentEffort};
