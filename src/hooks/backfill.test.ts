import {QueryClient} from '@tanstack/react-query';
import {BackfillReport} from '../api';
import {Segment} from '../models';

const backfill = jest.fn<Promise<BackfillReport>, []>();
jest.mock('./useFetcher', () => ({getFetcher: () => () => backfill()}));

import {backfillOnce} from './backfill';

const segment = (id: string, kom: number | null): Segment => ({id, name: `Segment ${id}`, kom}) as Segment;
const report = (updated: Segment[], gone: string[] = []): BackfillReport => ({
  detailIds: [],
  detailsMissing: 0,
  powerFetched: 0,
  segments: {activitiesLeft: 0, komsLeft: 0, changed: true, limited: false, updated, gone},
  limited: false,
});
const settle = () => new Promise(resolve => setTimeout(resolve, 5));

describe('the segments a backfill changed', () => {
  it('go into the loaded list without loading it again', async () => {
    const queryClient = new QueryClient();
    const load = jest.fn(async () => [segment('1', null), segment('2', 40)]);
    await queryClient.fetchQuery({queryKey: ['segments'], queryFn: load});
    backfill.mockResolvedValueOnce(report([segment('1', 100)], ['2']));

    await backfillOnce(queryClient);
    await settle();

    expect(queryClient.getQueryData(['segments'])).toEqual([segment('1', 100)]);
    expect(load).toHaveBeenCalledTimes(1);
  });

  it('go in after a list still on its way, which may have been read before them', async () => {
    const queryClient = new QueryClient();
    let arrive: (list: Segment[]) => void = () => {};
    const loading = queryClient.fetchQuery({
      queryKey: ['segments'],
      queryFn: () => new Promise<Segment[]>(resolve => (arrive = resolve)),
    });
    backfill.mockResolvedValueOnce(report([segment('1', 100)]));

    await backfillOnce(queryClient);
    arrive([segment('1', null)]);
    await loading;
    await settle();

    expect(queryClient.getQueryData(['segments'])).toEqual([segment('1', 100)]);
  });

  it('leave a list nobody asked for unloaded', async () => {
    const queryClient = new QueryClient();
    backfill.mockResolvedValueOnce(report([segment('1', 100)]));

    await backfillOnce(queryClient);
    await settle();

    expect(queryClient.getQueryData(['segments'])).toBeUndefined();
  });
});
