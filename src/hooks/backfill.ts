import {QueryClient} from '@tanstack/react-query';
import {BackfillReport} from '../api';
import {mergeSegments, Segment} from '../models';
import {getFetcher} from './useFetcher';

const backfillActivities = getFetcher<BackfillReport>('activities.backfill');

let running: Promise<BackfillReport> | null = null;

/**
 * Puts the segments a backfill changed into the list the KOM hunt has loaded, once it has: loading
 * it again would read thousands of them for the few that changed.
 */
const addSegments = async (queryClient: QueryClient, {segments: progress}: BackfillReport) => {
  if (null === progress || 0 === progress.updated.length + progress.gone.length) return;

  // A list on its way may have been read before these changes: they go in after it.
  const query = queryClient.getQueryCache().find<Segment[]>({queryKey: ['segments']});
  if ('fetching' === query?.state.fetchStatus) await query.promise?.catch(() => {});

  queryClient.setQueryData<Segment[]>(
    ['segments'],
    segments => segments && mergeSegments(segments, progress.updated, progress.gone),
  );
};

/**
 * Asks the server for a backfill, one call at a time: whoever asks while one runs gets that
 * one's answer. Two calls at once would read the same activities and segments from Strava
 * twice, and Strava's limit is short. The segments it changed go into the list on screen.
 */
const backfillOnce = (queryClient: QueryClient): Promise<BackfillReport> => {
  running ??= (async () => {
    try {
      const report = await backfillActivities();
      void addSegments(queryClient, report);

      return report;
    } finally {
      running = null;
    }
  })();

  return running;
};

export {backfillOnce};
