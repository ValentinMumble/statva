/**
 * How the server stores an activity and a segment, for the scripts that write to the store:
 * the same lists and the same order as api/_lib/activities.ts and api/_lib/segments.ts.
 * Change one, change the other.
 */

// What Strava sends with every activity that nothing in Statva reads.
export const UNREAD_FIELDS = [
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

export const DROPPED_FROM_DETAILS = [
  'splits_metric',
  'splits_standard',
  'laps',
  'similar_activities',
  'stats_visibility',
  ...UNREAD_FIELDS,
];

export const DROPPED_FROM_SUMMARY = [
  ...DROPPED_FROM_DETAILS,
  'segment_efforts',
  'best_efforts',
  'description',
  'private_note',
  'photos',
];

export const without = (activity, fields) =>
  Object.fromEntries(Object.entries(activity).filter(([field]) => !fields.includes(field)));

/** The details as stored: the full track only, the summary holds the light one. */
export const withFullTrackOnly = detail =>
  detail.map?.polyline ? {...detail, map: {id: detail.map.id, polyline: detail.map.polyline}} : detail;

const rounded = value => (Number.isFinite(value) ? Math.round(value * 1e5) / 1e5 : null);

/** A segment as stored: its values in a fixed order, with no field names and no id. */
export const packSegment = segment => [
  segment.name,
  segment.sport,
  segment.distance,
  segment.grade,
  segment.climb,
  rounded(segment.start?.[0]),
  rounded(segment.start?.[1]),
  rounded(segment.end?.[0]),
  rounded(segment.end?.[1]),
  segment.city ?? null,
  segment.best,
  segment.bestDate,
  segment.bestActivity,
  segment.tries,
  segment.rank ?? null,
  segment.kom ?? null,
  segment.komAt ?? null,
  segment.athletes ?? null,
  segment.efforts ?? null,
];

// The same segment and the same text as the server's own test (api/_test/segments.test.ts):
// if the two orders ever differ, one of the two checks fails.
const SAMPLE = {
  name: 'Segment 7',
  sport: 'Ride',
  distance: 1200.5,
  grade: 4.5,
  climb: 0,
  start: [48.2000004, -4.1234567],
  end: [48.21, -4.12],
  city: 'Rosnoën',
  best: 250,
  bestDate: '2026-11-08',
  bestActivity: '1002',
  tries: 3,
  rank: 4,
  kom: 240,
  komAt: 1796000000000,
  athletes: 900,
  efforts: 4000,
};
const SAMPLE_PACKED =
  '["Segment 7","Ride",1200.5,4.5,0,48.2,-4.12346,48.21,-4.12,"Rosnoën",250,"2026-11-08","1002",3,4,240,1796000000000,900,4000]';

/** Stops a script whose segment order no longer matches the server's. */
export const checkSegmentOrder = () => {
  if (JSON.stringify(packSegment(SAMPLE)) !== SAMPLE_PACKED)
    throw new Error('scripts/stored.mjs no longer packs a segment as api/_lib/segments.ts does');
};
