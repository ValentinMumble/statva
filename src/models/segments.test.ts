import {
  gapOf,
  huntList,
  HuntFilters,
  isHeld,
  segmentLength,
  raceTime,
  Segment,
  speedOf,
  sportsOf,
  summarize,
  segmentTerrain,
} from './segments';

const segment = (id: string, best: number, kom: number | null, extra: Partial<Segment> = {}): Segment => ({
  id,
  name: `Segment ${id}`,
  sport: 'Ride',
  distance: 2000,
  grade: 5,
  climb: 0,
  start: [48.2, -4.1],
  end: [48.21, -4.12],
  city: null,
  best,
  bestDate: '2026-11-08',
  bestActivity: '1',
  tries: 1,
  rank: null,
  kom,
  komAt: null === kom ? null : 1,
  athletes: 500,
  efforts: 2000,
  ...extra,
});

const ALL: HuntFilters = {sport: null, terrain: null, length: null, popular: false, held: false};

describe('the gap to the fastest time', () => {
  it('is in seconds and as a share of the record', () => {
    expect(gapOf(segment('1', 110, 100))).toEqual({seconds: 10, share: 0.1});
  });

  it('is nothing for a record held, and unknown before the record is read', () => {
    expect(gapOf(segment('1', 100, 100))).toEqual({seconds: 0, share: 0});
    expect(isHeld(segment('1', 100, 100))).toBe(true);
    // A record Strava has not caught up with yet: still held, never a negative gap.
    expect(gapOf(segment('1', 95, 100))).toEqual({seconds: 0, share: 0});
    expect(gapOf(segment('1', 100, null))).toBeNull();
    expect(isHeld(segment('1', 100, null))).toBe(false);
  });
});

describe('the list to chase', () => {
  const segments = [
    segment('far', 150, 100),
    segment('close', 104, 100),
    segment('held', 100, 100),
    segment('unread', 90, null),
    segment('long-close', 1010, 1000, {distance: 9000, grade: 0.5, athletes: 20}),
    segment('run', 330, 300, {sport: 'Run', grade: -4, distance: 800}),
  ];

  it('puts the closest first, without the records held or not yet read', () => {
    expect(huntList(segments, ALL).map(({id}) => id)).toEqual(['long-close', 'close', 'run', 'far']);
  });

  it('sorts by seconds, or by how many rode it', () => {
    expect(huntList(segments, ALL, 'seconds').map(({id}) => id)).toEqual(['close', 'long-close', 'run', 'far']);
    expect(huntList(segments, ALL, 'athletes').at(-1)?.id).toBe('long-close');
  });

  it('filters by sport, terrain, length and how many rode it', () => {
    expect(huntList(segments, {...ALL, sport: 'Run'}).map(({id}) => id)).toEqual(['run']);
    expect(huntList(segments, {...ALL, terrain: 'flat'}).map(({id}) => id)).toEqual(['long-close']);
    expect(huntList(segments, {...ALL, terrain: 'descent'}).map(({id}) => id)).toEqual(['run']);
    expect(huntList(segments, {...ALL, length: 'short'}).map(({id}) => id)).toEqual(['run']);
    expect(huntList(segments, {...ALL, popular: true}).map(({id}) => id)).toEqual(['close', 'run', 'far']);
  });

  it('lists the records held on their own', () => {
    expect(huntList(segments, {...ALL, held: true}).map(({id}) => id)).toEqual(['held']);
  });

  it('counts what is held and what is within reach', () => {
    expect(summarize(segments)).toEqual({segments: 6, known: 5, held: 1, within5: 2, within10: 3});
  });

  it('lists the sports, the most ridden first', () => {
    expect(sportsOf(segments)).toEqual(['Ride', 'Run']);
  });
});

describe('reading a segment', () => {
  it('tells climbs, flats and descents apart, and short from long', () => {
    expect(segmentTerrain({grade: 2})).toBe('climb');
    expect(segmentTerrain({grade: 1.9})).toBe('flat');
    expect(segmentTerrain({grade: -2})).toBe('descent');
    expect(segmentLength({distance: 999})).toBe('short');
    expect(segmentLength({distance: 5000})).toBe('medium');
    expect(segmentLength({distance: 5001})).toBe('long');
  });

  it('writes times as Strava does, and the speed they mean', () => {
    expect(raceTime(43)).toBe('43 s');
    expect(raceTime(425)).toBe('7:05');
    expect(raceTime(3723)).toBe('1:02:03');
    expect(speedOf({distance: 1000}, 100)).toBe(36);
  });
});
