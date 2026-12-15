import {haversine} from './ride-weather';
import {normalizeString} from './util';

/**
 * The KOM hunt: the segments a rider has ridden, with their best time and the fastest time
 * anyone set, to find the records within reach. Strava gives apps no leaderboard, so the gap to
 * the fastest time stands in for the place.
 */

// The rider's place on a segment as Strava's own page says it, out of how many, and when it was
// read there: Strava tells apps no place beyond the top 10.
type SegmentPlace = {place: number; of: number; at: number};

type Segment = {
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
  // Their best place, when an effort landed in the top 10.
  rank: number | null;
  // The fastest time anyone set (s), and when it was read; null until then.
  kom: number | null;
  komAt: number | null;
  // How many people did it, and how many times in all.
  athletes: number | null;
  efforts: number | null;
  // Their place read from Strava's page, when it was.
  place?: SegmentPlace | null;
};

/** The segments with those a fill call changed put in place, the new ones added and those Strava dropped left out. */
const mergeSegments = (segments: Segment[], updated: Segment[], gone: string[]): Segment[] => {
  const merged = new Map(segments.map(segment => [segment.id, segment]));
  for (const segment of updated) merged.set(segment.id, segment);
  for (const id of gone) merged.delete(id);

  return [...merged.values()];
};

type SegmentTerrain = 'climb' | 'flat' | 'descent';
type SegmentLength = 'short' | 'medium' | 'long';

// Under 2% either way reads as flat.
const FLAT_GRADE = 2;
const SHORT_METRES = 1000;
const LONG_METRES = 5000;
// A record means little on a segment few people rode.
const POPULAR_ATHLETES = 100;
// "Near me": segments starting within this distance of the rider.
const NEAR_KM = 25;

const segmentTerrain = ({grade}: Pick<Segment, 'grade'>): SegmentTerrain =>
  grade >= FLAT_GRADE ? 'climb' : grade <= -FLAT_GRADE ? 'descent' : 'flat';

const segmentLength = ({distance}: Pick<Segment, 'distance'>): SegmentLength =>
  distance < SHORT_METRES ? 'short' : distance <= LONG_METRES ? 'medium' : 'long';

type Gap = {seconds: number; share: number};

/** How far the rider's best is from the fastest time: nothing once they hold it, null while it is not known. */
const gapOf = ({best, kom}: Pick<Segment, 'best' | 'kom'>): Gap | null => {
  if (null === kom || kom <= 0) return null;
  const seconds = Math.max(0, best - kom);

  return {seconds, share: seconds / kom};
};

/** Whether the rider holds the record: the fastest time, or a first place on an effort. */
const isHeld = (segment: Segment): boolean => 0 === gapOf(segment)?.seconds;

type HuntFilters = {
  sport: string | null;
  terrain: SegmentTerrain | null;
  length: SegmentLength | null;
  popular: boolean;
  // Only the records the rider holds, or all but them.
  held: boolean;
  hideHeld?: boolean;
  // Only the segments where an effort landed in the top 10: the only places Strava tells apps.
  top10?: boolean;
  // Only the segments of one town, or starting near a point ([latitude, longitude]).
  town?: string | null;
  around?: number[] | null;
  // Only the segments whose name or town holds every word typed, whatever the case or accents.
  search?: string;
};

type HuntSort = 'share' | 'seconds' | 'athletes' | 'place';

/**
 * The rider's place to show: the one read from Strava's page when there is one (with out of how
 * many, and when), else the best top 10 place an effort landed in, as it was that day. A first
 * place of the day that has since been beaten (the fastest time is now quicker than the rider's
 * best) is no place any more: they are second at best, and nothing says how far down.
 */
const placeOf = (
  segment: Pick<Segment, 'place' | 'rank' | 'best' | 'kom'>,
): {place: number; of: number | null; readAt: number | null} | null => {
  const {place, rank} = segment;
  if (null != place) return {place: place.place, of: place.of, readAt: place.at};
  if (null === rank) return null;

  const beaten = 1 === rank && 0 < (gapOf(segment)?.seconds ?? 0);

  return beaten ? null : {place: rank, of: null, readAt: null};
};

const isNear = ({start}: Pick<Segment, 'start'>, [lat, lng]: number[]): boolean =>
  2 === start.length && haversine({lat, lng}, {lat: start[0], lng: start[1]}) <= NEAR_KM * 1000;

const isSearched = ({name, city}: Pick<Segment, 'name' | 'city'>, search: string): boolean => {
  const text = normalizeString(`${name} ${city ?? ''}`);

  return normalizeString(search)
    .split(/\s+/)
    .every(word => text.includes(word));
};

const matches = (
  segment: Segment,
  {sport, terrain, length, popular, held, hideHeld, top10, town, around, search}: HuntFilters,
): boolean =>
  (null === sport || sport === segment.sport) &&
  (null === terrain || terrain === segmentTerrain(segment)) &&
  (null === length || length === segmentLength(segment)) &&
  (!popular || POPULAR_ATHLETES <= (segment.athletes ?? 0)) &&
  (!top10 || (placeOf(segment)?.place ?? Infinity) <= 10) &&
  (null == town || town === segment.city) &&
  (null == around || isNear(segment, around)) &&
  (undefined === search || '' === search.trim() || isSearched(segment, search.trim())) &&
  (!held || isHeld(segment)) &&
  (!hideHeld || !isHeld(segment));

/**
 * The segments whose fastest time is known, the closest first: the rider's own records lead (no
 * gap), or are listed alone (held). By the gap as a share of the record, in seconds, by how many
 * rode it, or by the rider's place.
 */
const huntList = (segments: Segment[], filters: HuntFilters, sort: HuntSort = 'share'): Segment[] => {
  const by: Record<HuntSort, (segment: Segment) => number> = {
    share: segment => gapOf(segment)?.share ?? 0,
    seconds: segment => gapOf(segment)?.seconds ?? 0,
    athletes: segment => -(segment.athletes ?? 0),
    // A record held is a first place; segments with no place known come last.
    place: segment => (isHeld(segment) ? 1 : (placeOf(segment)?.place ?? Number.MAX_SAFE_INTEGER)),
  };

  return segments
    .filter(segment => null !== gapOf(segment) && matches(segment, filters))
    .sort(
      (first, second) =>
        by[sort](first) - by[sort](second) ||
        // Equal on that (the segments with no place, say): the closest first.
        by.share(first) - by.share(second) ||
        (second.athletes ?? 0) - (first.athletes ?? 0) ||
        first.name.localeCompare(second.name),
    );
};

/** The sports the segments are of, the most ridden first. */
const sportsOf = (segments: Segment[]): string[] => {
  const counts = new Map<string, number>();
  for (const {sport} of segments) counts.set(sport, (counts.get(sport) ?? 0) + 1);

  return [...counts].sort(([, first], [, second]) => second - first).map(([sport]) => sport);
};

/** The towns the segments are in, with how many each has, the most first. */
const townsOf = (segments: Segment[]): {town: string; count: number}[] => {
  const counts = new Map<string, number>();
  for (const {city} of segments) if (null !== city && '' !== city) counts.set(city, (counts.get(city) ?? 0) + 1);

  return [...counts]
    .map(([town, count]) => ({town, count}))
    .sort((first, second) => second.count - first.count || first.town.localeCompare(second.town));
};

type HuntSummary = {segments: number; known: number; held: number; within5: number; within10: number};

/** The hunt at a glance: how many segments, records held, and records within 5% and 10%. */
const summarize = (segments: Segment[]): HuntSummary => {
  const gaps = segments.flatMap(segment => gapOf(segment) ?? []);
  const within = (share: number) => gaps.filter(gap => 0 < gap.seconds && gap.share <= share).length;

  return {
    segments: segments.length,
    known: gaps.length,
    held: gaps.filter(({seconds}) => 0 === seconds).length,
    within5: within(0.05),
    within10: within(0.1),
  };
};

/** A place as it is said: 1st, 2nd, 3rd, 4th, 11th, 22nd. */
const ordinal = (place: number): string => {
  const tens = place % 100;
  const suffix = 10 < tens && tens < 14 ? 'th' : (['th', 'st', 'nd', 'rd'][place % 10] ?? 'th');

  return `${place}${suffix}`;
};

/** A time on a segment, as Strava writes it: 43 s, 7:05, 1:02:03. */
const raceTime = (seconds: number): string => {
  const whole = Math.round(seconds);
  if (whole < 60) return `${whole} s`;

  const hours = Math.floor(whole / 3600);
  const minutes = Math.floor((whole % 3600) / 60);
  const rest = String(whole % 60).padStart(2, '0');

  return 0 === hours ? `${minutes}:${rest}` : `${hours}:${String(minutes).padStart(2, '0')}:${rest}`;
};

/** The speed a time means on the segment (km/h). */
const speedOf = ({distance}: Pick<Segment, 'distance'>, seconds: number): number =>
  0 < seconds ? (distance / seconds) * 3.6 : 0;

export {
  gapOf,
  huntList,
  isHeld,
  mergeSegments,
  NEAR_KM,
  ordinal,
  placeOf,
  segmentLength,
  POPULAR_ATHLETES,
  raceTime,
  speedOf,
  sportsOf,
  summarize,
  segmentTerrain,
  townsOf,
};
export type {Gap, HuntFilters, HuntSort, HuntSummary, Segment, SegmentLength, SegmentPlace, SegmentTerrain};
