import {readAt, readChanges, withChanges} from './changes';

const changesOf = jest.fn();
jest.mock('./useFetcher', () => ({
  getFetcher:
    () =>
    (...args: unknown[]) =>
      changesOf(...args),
}));

beforeEach(() => {
  changesOf.mockReset();
  Object.assign(readAt, {activities: null, details: null});
});

test('reads everything when nothing was kept, without asking for changes', async () => {
  expect(await readChanges('activities')).toBeNull();
  expect(changesOf).not.toHaveBeenCalled();
});

test('asks for what changed since, and from the new time the next time', async () => {
  readAt.details = 100;
  changesOf.mockResolvedValue({at: 200, whole: false, entries: {1: null}});

  expect(await readChanges('details')).toEqual({1: null});
  await readChanges('details');

  expect(changesOf.mock.calls).toEqual([
    ['details', 100],
    ['details', 200],
  ]);
  expect(readAt).toEqual({activities: null, details: 200});
});

test('reads everything, from the time kept, when too much changed', async () => {
  readAt.activities = 100;
  changesOf.mockResolvedValue({at: 200, whole: true, entries: {}});

  expect(await readChanges('activities')).toBeNull();
  expect(readAt.activities).toBe(100);
});

test('puts the changes in: new ones added, newer copies in place, those gone left out', () => {
  expect(withChanges({1: 'a', 2: 'b', 3: 'c'}, {2: 'B', 3: null, 4: 'd'})).toEqual({1: 'a', 2: 'B', 4: 'd'});
});
