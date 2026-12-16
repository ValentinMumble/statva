import {install, makeActivities} from './fakes.js';
import {changeActivity, forgetAthlete, refreshActivity, syncActivities} from '../_lib/sync.js';
import {sessionCookie} from '../_lib/session.js';
import {POST as store} from '../store.js';

const HOUR_MS = 3_600_000;
const START = Date.UTC(2026, 5, 1, 12);

type Changes = {at: number; whole: boolean; entries: Record<string, {name?: string} | null>};

const ask = async <T>(body: unknown): Promise<T> =>
  (await (
    await store(
      new Request('https://statva.test/api/store', {
        method: 'POST',
        headers: {'Content-Type': 'application/json', cookie: sessionCookie('42').split(';')[0]},
        body: JSON.stringify(body),
      }),
    )
  ).json()) as T;

const changes = async (name: string, since: number) => await ask<Changes>({command: 'hchanges', name, since});

/** A rider whose whole history is stored, read by their browser an hour later. */
const storedRider = async (count = 3) => {
  const fake = install();
  fake.login('42');
  fake.strava.activities = makeActivities(count);
  await syncActivities('42');
  // Strava's list says a little less of an activity than its details do: the next sync settles it.
  await syncActivities('42');
  jest.setSystemTime(START + HOUR_MS);
  const {at} = await ask<{at: number}>({command: 'hpage', name: 'activities', page: 0});
  jest.setSystemTime(START + 2 * HOUR_MS);

  return {fake, at};
};

describe('what changed since a browser read everything', () => {
  beforeEach(() => jest.useFakeTimers({now: START, doNotFake: ['setTimeout', 'setImmediate', 'nextTick']}));
  afterEach(() => jest.useRealTimers());

  it('is nothing after a sync that finds nothing new', async () => {
    const {at} = await storedRider();

    await syncActivities('42');

    expect(at).toBe(START + HOUR_MS);
    expect(await changes('activities', at)).toEqual({at: START + 2 * HOUR_MS, whole: false, entries: {}});
    expect(await changes('details', at)).toMatchObject({whole: false, entries: {}});
  });

  it('is a new activity, a renamed one and a deleted one', async () => {
    const {fake, at} = await storedRider();

    fake.strava.activities.unshift({id: 5000, name: 'New ride', start_date: '2026-06-01T08:00:00Z'});
    fake.strava.activities = fake.strava.activities.filter(({id}) => 1001 !== id);
    await syncActivities('42');
    await changeActivity('42', '1002', {name: 'Renamed'});
    await refreshActivity('42', '1001');

    for (const name of ['activities', 'details']) {
      const {whole, entries} = await changes(name, at);
      expect(whole).toBe(false);
      expect(Object.keys(entries).sort()).toEqual(['1001', '1002', '5000']);
      expect(entries).toMatchObject({1001: null, 1002: {name: 'Renamed'}, 5000: {id: '5000', name: 'New ride'}});
    }
  });

  it('is an activity edited on Strava that a sync lists again', async () => {
    const {fake, at} = await storedRider();

    Object.assign(fake.strava.activities[0], {name: 'Edited on Strava'});
    await syncActivities('42');

    expect((await changes('activities', at)).entries).toMatchObject({1003: {name: 'Edited on Strava'}});
    expect(Object.keys((await changes('activities', at)).entries)).toEqual(['1003']);
  });

  it('is sent again when it was stored just before the read, as it may have missed it', async () => {
    const {at} = await storedRider();

    await changeActivity('42', '1002', {name: 'Renamed'});

    expect(Object.keys((await changes('activities', START + 2 * HOUR_MS + 5_000)).entries)).toEqual(['1002']);
    expect(Object.keys((await changes('activities', START + 2 * HOUR_MS + 120_000)).entries)).toEqual([]);
    expect(Object.keys((await changes('activities', at)).entries)).toEqual(['1002']);
  });

  it('is everything when there is too much of it, or when the history is paged in anew', async () => {
    const {fake, at} = await storedRider();

    fake.strava.activities = makeActivities(600);
    fake.hashes['athlete:42:sync'] = {};
    await syncActivities('42');
    expect(await changes('activities', at)).toMatchObject({whole: true, entries: {}});

    await forgetAthlete('42');
    expect(fake.hashes['athlete:42:activities-changed']).toBeUndefined();
    fake.strava.activities = makeActivities(1);
    await syncActivities('42');
    expect(await changes('activities', at)).toMatchObject({whole: true, entries: {}});
  });

  it('is only told for activities and their details', async () => {
    await storedRider();

    expect(await changes('segments', 0)).toEqual({error: 'Not allowed'});
    expect(await ask({command: 'hgetall', name: 'activities-changed'})).toEqual({error: 'Not allowed'});
  });
});
