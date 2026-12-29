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
  athlete?: {id: string};
  start_date: string;
  segment_efforts?: StravaSegmentEffort[];
  map?: {id?: string; summary_polyline?: string; polyline?: string};
  [field: string]: unknown;
};

// What Strava sends with every activity, summary or detailed, that nothing in Statva reads. Kept
// out of the store: on 1,300 activities they weighed over 1 MB. Strava still has them.
const UNREAD_FIELDS = [
  'resource_state',
  'utc_offset',
  'location_city',
  'location_state',
  'location_country',
  'heartrate_opt_out',
  'display_hide_heartrate_option',
  'elev_high',
  'elev_low',
  'upload_id',
  'upload_id_str',
  'from_accepted_tag',
  'has_kudoed',
  'perceived_exertion',
  'prefer_perceived_exertion',
  'embed_token',
  'available_zones',
  'sport_image_visibility',
];

// Heavy fields of a detailed activity that nothing in Statva reads.
const DROPPED_FROM_DETAILS = [
  'splits_metric',
  'splits_standard',
  'laps',
  'similar_activities',
  'stats_visibility',
  ...UNREAD_FIELDS,
];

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

/** A summary from Strava's list as stored: without what nothing reads. */
const cleanSummary = (activity: StravaActivity): StravaActivity => without(activity, UNREAD_FIELDS);

/**
 * A detailed activity as stored: segment efforts cut down to the KOM rank, and the full track
 * without the light one beside it (the summary holds that one). A map with no full track is
 * kept as it is.
 */
const cleanDetail = (activity: StravaActivity): StravaActivity => ({
  ...without(activity, DROPPED_FROM_DETAILS),
  ...(activity.map?.polyline ? {map: {id: activity.map.id, polyline: activity.map.polyline}} : {}),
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

export {cleanDetail, cleanSummary, isStatvaUpload, summaryOf, UPLOAD_EXTERNAL_ID_PREFIX};
export type {StravaActivity, StravaSegmentEffort};
