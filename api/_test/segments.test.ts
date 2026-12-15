import {install} from './fakes.js';
import {
  backfillSegments,
  foldEfforts,
  packSegment,
  secondsOf,
  unpackSegment,
  unpackSegments,
} from '../_lib/segments.js';
import {backfillActivities, refreshActivity} from '../_lib/sync.js';

const DAY_MS = 86400000;

const effort = (segmentId: number, time: number, extra: Record<string, unknown> = {}) => ({
  elapsed_time: time,
  start_date_local: '2026-11-08T11:16:11Z',
  kom_rank: null,
  segment: {
    id: segmentId,
    name: `Segment ${segmentId}`,
    activity_type: 'Ride',
    distance: 1200,
    average_grade: 4.5,
    climb_category: 0,
    start_latlng: [48.2, -4.1],
    end_latlng: [48.21, -4.12],
    city: 'Rosnoën',
  },
  ...extra,
});

const ride = (id: number, efforts: unknown[], extra: Record<string, unknown> = {}) => ({
  id,
  name: `Ride ${id}`,
  sport_type: 'Ride',
  start_date: '2026-11-08T10:00:00Z',
  distance: 30000,
  segment_efforts: efforts,
  ...extra,
});

const segments = (fake: ReturnType<typeof install>) => unpackSegments(fake.read('athlete:42:segments'));

describe('the times Strava writes on a segment', () => {
  it('reads seconds alone, minutes and hours', () => {
    expect(secondsOf('43s')).toBe(43);
    expect(secondsOf('7:05')).toBe(425);
    expect(secondsOf('1:02:03')).toBe(3723);
  });

  it('gives nothing for what is no time', () => {
    expect(secondsOf(undefined)).toBeNull();
    expect(secondsOf('')).toBeNull();
    expect(secondsOf('fast')).toBeNull();
  });
});

describe('a segment as stored', () => {
  const segment = {
    id: '7',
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

  it('is a list of values with no field names, and reads back the same, places to a metre', () => {
    const packed = packSegment(segment);

    expect(JSON.stringify(packed)).toBe(
      '["Segment 7","Ride",1200.5,4.5,0,48.2,-4.12346,48.21,-4.12,"Rosnoën",250,"2026-11-08","1002",3,4,240,1796000000000,900,4000]',
    );
    expect(unpackSegment('7', packed)).toEqual({...segment, start: [48.2, -4.12346]});
  });

  it('keeps what is not known yet as nothing', () => {
    const fresh = {
      ...segment,
      start: [],
      end: [],
      city: null,
      rank: null,
      kom: null,
      komAt: null,
      athletes: null,
      efforts: null,
    };

    expect(unpackSegment('7', JSON.parse(JSON.stringify(packSegment(fresh))))).toEqual(fresh);
  });

  it('still reads one stored by field name', () => {
    expect(unpackSegment('7', segment)).toEqual(segment);
    expect(unpackSegment('7', null)).toBeNull();
  });
});

describe('the segments of the KOM hunt', () => {
  it('stores each segment as a list, and turns one stored by field name into a list when it changes', async () => {
    const fake = install();
    fake.login('42');
    fake.strava.activities = [ride(1002, [effort(7, 250)]), ride(1001, [effort(7, 300)])];

    await refreshActivity('42', '1001');
    expect(Array.isArray(fake.read('athlete:42:segments')['7'])).toBe(true);

    // As stored before: by field name.
    fake.run(['hset', 'athlete:42:segments', '7', JSON.stringify(segments(fake)['7'])]);
    expect(Array.isArray(fake.read('athlete:42:segments')['7'])).toBe(false);

    await refreshActivity('42', '1002');

    expect(Array.isArray(fake.read('athlete:42:segments')['7'])).toBe(true);
    expect(segments(fake)['7']).toMatchObject({id: '7', best: 250, bestActivity: '1002', tries: 2});
  });

  it('keeps the best time, the tries and a top 10 place from the activities read', async () => {
    const fake = install();
    fake.login('42');
    fake.strava.activities = [
      ride(1002, [effort(7, 250, {kom_rank: 4}), effort(8, 60)]),
      ride(1001, [effort(7, 300), effort(7, 280)]),
    ];

    await refreshActivity('42', '1001');
    await refreshActivity('42', '1002');

    expect(segments(fake)['7']).toMatchObject({
      id: '7',
      name: 'Segment 7',
      sport: 'Ride',
      distance: 1200,
      grade: 4.5,
      best: 250,
      bestDate: '2026-11-08',
      bestActivity: '1002',
      tries: 3,
      rank: 4,
      kom: null,
    });
    expect(segments(fake)['8']).toMatchObject({best: 60, tries: 1, rank: null});
  });

  it('counts an activity read twice once, and leaves hazardous segments out', async () => {
    const fake = install();
    fake.login('42');
    const hazardous = effort(9, 40);
    fake.strava.activities = [
      ride(1001, [effort(7, 300), {...hazardous, segment: {...hazardous.segment, hazardous: true}}]),
    ];

    await refreshActivity('42', '1001');
    await refreshActivity('42', '1001');

    expect(segments(fake)['7'].tries).toBe(1);
    expect(segments(fake)['9']).toBeUndefined();
  });

  it('reads the fastest time of each segment, the top 10 ones first, then waits', async () => {
    const fake = install();
    fake.login('42');
    fake.strava.activities = [ride(1001, [effort(7, 300), effort(8, 100, {kom_rank: 2})])];
    fake.strava.segments = {
      '7': {name: 'Segment 7', xoms: {kom: '4:10', qom: '5:00'}, athlete_count: 900, effort_count: 4000},
      '8': {
        name: 'Segment 8, renamed',
        xoms: {kom: '1:35', qom: '1:50'},
        athlete_count: 50,
        effort_count: 80,
        athlete_segment_stats: {pr_elapsed_time: 98, pr_date: '2025-06-01', pr_activity_id_str: '900', effort_count: 5},
      },
    };
    await refreshActivity('42', '1001');
    fake.strava.calls.length = 0;
    const now = Date.UTC(2026, 10, 30);

    const report = await backfillSegments('42', now);

    expect(report).toMatchObject({activitiesLeft: 0, komsLeft: 0, changed: true, limited: false, gone: []});
    // What it changed comes back as stored, for the page to put in its list.
    expect(Object.fromEntries(report.updated.map(segment => [segment.id, segment]))).toEqual(segments(fake));
    expect(fake.strava.calls).toEqual(['/api/v3/segments/8', '/api/v3/segments/7']);
    expect(segments(fake)['7']).toMatchObject({
      kom: 250,
      komAt: now,
      athletes: 900,
      efforts: 4000,
      best: 300,
      tries: 1,
    });
    // Strava's own best time and count of tries win over what the activities said.
    expect(segments(fake)['8']).toMatchObject({
      name: 'Segment 8, renamed',
      kom: 95,
      best: 98,
      bestDate: '2025-06-01',
      bestActivity: '900',
      tries: 5,
    });
    // Close to the record: read again in a month. Far from it: in four.
    const due = fake.read('athlete:42:segment-due');
    expect(due['8']).toBe(now + 30 * DAY_MS);
    expect(due['7']).toBe(now + 120 * DAY_MS);

    fake.strava.calls.length = 0;
    expect((await backfillSegments('42', now + DAY_MS)).changed).toBe(false);
    expect(fake.strava.calls).toEqual([]);
    await backfillSegments('42', now + 31 * DAY_MS);
    expect(fake.strava.calls).toEqual(['/api/v3/segments/8']);
  });

  it('reads the segments ridden most often first, after the top 10 places', async () => {
    const fake = install();
    fake.login('42');
    fake.strava.activities = [
      ride(1003, [effort(7, 300), effort(8, 100), effort(9, 50, {kom_rank: 6})]),
      ride(1002, [effort(8, 110)]),
      ride(1001, [effort(8, 105), effort(10, 70), effort(10, 75)]),
    ];
    fake.strava.segments = Object.fromEntries(['7', '8', '9', '10'].map(id => [id, {xoms: {kom: '40s'}}]));
    for (const id of ['1001', '1002', '1003']) await refreshActivity('42', id);
    fake.strava.calls.length = 0;

    await backfillSegments('42');

    // A top 10 place, then 3 tries, 2 tries and 1.
    expect(fake.strava.calls).toEqual(['9', '8', '10', '7'].map(id => `/api/v3/segments/${id}`));
  });

  it('puts the segments noted before there was an order in order, once', async () => {
    const fake = install();
    fake.login('42');
    fake.strava.activities = [ride(1002, [effort(7, 300), effort(8, 100)]), ride(1001, [effort(8, 105)])];
    fake.strava.segments = {'7': {xoms: {kom: '40s'}}, '8': {xoms: {kom: '40s'}}};
    await refreshActivity('42', '1001');
    await refreshActivity('42', '1002');
    // As the first version left them: all due at the same time.
    fake.run(['hset', 'athlete:42:segment-due', '7', '1', '8', '1']);
    fake.strava.calls.length = 0;

    await backfillSegments('42');

    expect(fake.strava.calls).toEqual(['/api/v3/segments/8', '/api/v3/segments/7']);
    expect(fake.read('athlete:42:sync').segmentOrder).toBe(2);
  });

  it('reads the women’s record for a woman', async () => {
    const fake = install();
    fake.login('42');
    fake.strings['athlete:42:profile'] = JSON.stringify({sex: 'F'});
    fake.strava.activities = [ride(1001, [effort(7, 300)])];
    fake.strava.segments = {'7': {xoms: {kom: '4:10', qom: '5:00'}}};
    await refreshActivity('42', '1001');

    await backfillSegments('42');

    expect(segments(fake)['7'].kom).toBe(300);
  });

  it('reads the efforts of activities stored before, newest first, skipping those with none', async () => {
    const fake = install();
    fake.login('42');
    fake.strava.activities = [
      ride(1003, [effort(7, 290)]),
      ride(1002, [], {trainer: true}),
      ride(1001, [effort(7, 300)]),
    ];
    fake.strava.segments = {'7': {xoms: {kom: '4:10'}}};
    // Stored before the KOM hunt: details, but no efforts read.
    for (const activity of fake.strava.activities) {
      const stored = JSON.stringify({...activity, segment_efforts: []});
      fake.run(['hset', 'athlete:42:details', String(activity.id), stored]);
      fake.run(['hset', 'athlete:42:activities', String(activity.id), stored]);
    }

    const report = await backfillSegments('42');

    expect(fake.strava.calls.filter(call => call.includes('/activities/'))).toEqual([
      '/api/v3/activities/1003',
      '/api/v3/activities/1001',
    ]);
    expect(report.activitiesLeft).toBe(0);
    expect(segments(fake)['7']).toMatchObject({best: 290, bestActivity: '1003', tries: 2});
  });

  it('forgets a segment Strava no longer has', async () => {
    const fake = install();
    fake.login('42');
    fake.strava.activities = [ride(1001, [effort(7, 300)])];
    await refreshActivity('42', '1001');

    const report = await backfillSegments('42');

    expect(report).toMatchObject({updated: [], gone: ['7']});
    expect(segments(fake)['7']).toBeUndefined();
    expect(fake.read('athlete:42:segment-due')['7']).toBeUndefined();
  });

  it('stops at 90% of the shared rate limit, and says what is left', async () => {
    const fake = install();
    fake.login('42');
    fake.strava.activities = [ride(1001, [effort(7, 300), effort(8, 100), effort(9, 50)])];
    fake.strava.segments = {'7': {xoms: {kom: '4:10'}}, '8': {xoms: {kom: '1:35'}}, '9': {xoms: {kom: '45s'}}};
    await refreshActivity('42', '1001');
    fake.strava.usage = {short: 89, daily: 100};

    const report = await backfillSegments('42');

    // It goes by what Strava last reported: 89 then 90 of 100, where it stops.
    expect(report).toMatchObject({komsLeft: 1, limited: false});
  });

  it('stops reading at its deadline, and reads an activity again when it was cut before the end', async () => {
    const fake = install();
    fake.login('42');
    fake.strava.activities = [ride(1001, [effort(7, 300)])];
    fake.strava.segments = {'7': {xoms: {kom: '4:10'}}};
    const stored = JSON.stringify({...fake.strava.activities[0], segment_efforts: []});
    fake.run(['hset', 'athlete:42:details', '1001', stored]);
    fake.run(['hset', 'athlete:42:activities', '1001', stored]);

    // No time left: nothing is asked of Strava, and the activity is still to read.
    const cut = await backfillSegments('42', Date.now(), Date.now() - 1);
    expect(fake.strava.calls).toEqual([]);
    expect(cut).toMatchObject({activitiesLeft: 1, limited: false});
    expect(fake.read('athlete:42:segment-activities')['1001']).toBeUndefined();

    const next = await backfillSegments('42');
    expect(next).toMatchObject({activitiesLeft: 0, komsLeft: 0, changed: true});
    // Found in the activity, then its fastest time read: told once, with both.
    expect(next.updated).toEqual([segments(fake)['7']]);
    expect(fake.read('athlete:42:segment-activities')['1001']).toBe(1);
  });

  it('fills the segments in with the backfill, after details and power', async () => {
    const fake = install();
    fake.login('42');
    fake.strava.activities = [ride(1001, [effort(7, 300)])];
    fake.strava.segments = {'7': {xoms: {kom: '4:10'}}};
    await foldEfforts('42', {...fake.strava.activities[0], id: '1001'} as never);

    const report = await backfillActivities('42');

    expect(report.segments).toMatchObject({activitiesLeft: 0, komsLeft: 0, changed: true, limited: false});
    expect(segments(fake)['7'].kom).toBe(250);
  });
});
