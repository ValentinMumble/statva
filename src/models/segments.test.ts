import {
  gapOf,
  huntList,
  HuntFilters,
  isHeld,
  mergeSegments,
  ordinal,
  placeOf,
  segmentLength,
  raceTime,
  Segment,
  speedOf,
  sportsOf,
  summarize,
  segmentTerrain,
  townsOf,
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

describe('the segments a fill call changed', () => {
  it('go in place, new ones at the end, and those Strava dropped leave', () => {
    const list = [segment('1', 110, null), segment('2', 50, 40), segment('3', 70, 60)];
    const merged = mergeSegments(list, [segment('1', 110, 100), segment('4', 90, null)], ['3']);

    expect(merged.map(({id}) => id)).toEqual(['1', '2', '4']);
    expect(merged[0].kom).toBe(100);
    expect(merged[1]).toBe(list[1]);
  });
});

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

  it('puts the records held first, then the closest, without those not yet read', () => {
    expect(huntList(segments, ALL).map(({id}) => id)).toEqual(['held', 'long-close', 'close', 'run', 'far']);
  });

  it('sorts by seconds, or by how many rode it', () => {
    expect(huntList(segments, ALL, 'seconds').map(({id}) => id)).toEqual(['held', 'close', 'long-close', 'run', 'far']);
    expect(huntList(segments, ALL, 'athletes').at(-1)?.id).toBe('long-close');
  });

  it('filters by sport, terrain, length and how many rode it', () => {
    expect(huntList(segments, {...ALL, sport: 'Run'}).map(({id}) => id)).toEqual(['run']);
    expect(huntList(segments, {...ALL, terrain: 'flat'}).map(({id}) => id)).toEqual(['long-close']);
    expect(huntList(segments, {...ALL, terrain: 'descent'}).map(({id}) => id)).toEqual(['run']);
    expect(huntList(segments, {...ALL, length: 'short'}).map(({id}) => id)).toEqual(['run']);
    expect(huntList(segments, {...ALL, popular: true}).map(({id}) => id)).toEqual(['held', 'close', 'run', 'far']);
  });

  it('keeps only the segments with a top 10 place, when asked', () => {
    const placed = [
      ...segments,
      segment('placed', 120, 100, {rank: 4}),
      // A place read from Strava wins over the one of the day: no longer in the top 10.
      segment('passed', 110, 100, {rank: 9, place: {place: 14, of: 300, at: 1}}),
      segment('read', 130, 100, {place: {place: 2, of: 3749, at: 1}}),
    ];

    expect(huntList(placed, {...ALL, top10: true}).map(({id}) => id)).toEqual(['placed', 'read']);
  });

  it('sorts by place, the segments with none last', () => {
    const placed = [
      segment('none', 101, 100),
      segment('fourth', 150, 100, {rank: 4}),
      segment('second', 130, 100, {place: {place: 2, of: 3749, at: 1}}),
      // A record held counts as first, even with no place noted.
      segment('mine', 100, 100),
    ];

    expect(huntList(placed, ALL, 'place').map(({id}) => id)).toEqual(['mine', 'second', 'fourth', 'none']);
  });

  it('shows the place read from Strava, else the top 10 place of the day', () => {
    const times = {best: 110, kom: 100};

    expect(placeOf({...times, rank: 4, place: {place: 12, of: 500, at: 7}})).toEqual({place: 12, of: 500, readAt: 7});
    expect(placeOf({...times, rank: 4, place: null})).toEqual({place: 4, of: null, readAt: null});
    expect(placeOf({...times, rank: null})).toBeNull();
  });

  it('drops a first place of the day that has since been beaten', () => {
    // First when ridden, but the fastest time is now quicker: second at best, nobody knows where.
    expect(placeOf({best: 1595, kom: 1492, rank: 1})).toBeNull();
    // Still the fastest, or the fastest time not read yet: the first place stands.
    expect(placeOf({best: 100, kom: 100, rank: 1})).toEqual({place: 1, of: null, readAt: null});
    expect(placeOf({best: 100, kom: null, rank: 1})).toEqual({place: 1, of: null, readAt: null});
    // Strava's own page said where they stand now: that is kept.
    expect(placeOf({best: 110, kom: 100, rank: 1, place: {place: 2, of: 39, at: 7}})?.place).toBe(2);
  });

  it('keeps the segments of one town, or those starting near a point', () => {
    const spread = [
      segment('nantes', 110, 100, {city: 'Nantes', start: [47.22, -1.55]}),
      segment('nantes-too', 120, 100, {city: 'Nantes', start: [47.25, -1.52]}),
      segment('ploemeur', 105, 100, {city: 'Plœmeur', start: [47.74, -3.4]}),
      segment('nowhere', 101, 100, {city: null, start: []}),
    ];

    expect(huntList(spread, {...ALL, town: 'Nantes'}).map(({id}) => id)).toEqual(['nantes', 'nantes-too']);
    // 25 km around Lorient: Plœmeur is next door, Nantes 130 km away.
    expect(huntList(spread, {...ALL, around: [47.75, -3.37]}).map(({id}) => id)).toEqual(['ploemeur']);
    expect(townsOf(spread)).toEqual([
      {town: 'Nantes', count: 2},
      {town: 'Plœmeur', count: 1},
    ]);
  });

  it('searches names and towns, whatever the case or accents', () => {
    const named = [
      segment('erdre', 110, 100, {name: 'De l’Erdre à la Loire', city: 'Sucé-sur-Erdre'}),
      segment('launay', 105, 100, {name: 'Boulevard de Launay', city: 'Nantes'}),
    ];

    expect(huntList(named, {...ALL, search: 'erdre a la'}).map(({id}) => id)).toEqual(['erdre']);
    expect(huntList(named, {...ALL, search: 'SUCE'}).map(({id}) => id)).toEqual(['erdre']);
    expect(huntList(named, {...ALL, search: 'nantes launay'}).map(({id}) => id)).toEqual(['launay']);
    expect(huntList(named, {...ALL, search: '  '})).toHaveLength(2);
    expect(huntList(named, {...ALL, search: 'ventoux'})).toHaveLength(0);
  });

  it('puts the closest first among the segments with no place, when sorting by place', () => {
    const unplaced = [segment('far', 150, 100), segment('near', 104, 100), segment('third', 130, 100, {rank: 3})];

    expect(huntList(unplaced, ALL, 'place').map(({id}) => id)).toEqual(['third', 'near', 'far']);
  });

  it('lists the records held on their own, or leaves them out', () => {
    expect(huntList(segments, {...ALL, held: true}).map(({id}) => id)).toEqual(['held']);
    expect(huntList(segments, {...ALL, hideHeld: true}).map(({id}) => id)).toEqual([
      'long-close',
      'close',
      'run',
      'far',
    ]);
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
    expect([1, 2, 3, 4, 10, 11, 12, 13, 21, 22, 103].map(ordinal)).toEqual([
      '1st',
      '2nd',
      '3rd',
      '4th',
      '10th',
      '11th',
      '12th',
      '13th',
      '21st',
      '22nd',
      '103rd',
    ]);
    expect(speedOf({distance: 1000}, 100)).toBe(36);
  });
});
