import {BackfillReport} from '../api';
import {getFetcher} from './useFetcher';

const backfillActivities = getFetcher<BackfillReport>('activities.backfill');

let running: Promise<BackfillReport> | null = null;

/**
 * Asks the server for a backfill, one call at a time: whoever asks while one runs gets that
 * one's answer. Two calls at once would read the same activities and segments from Strava
 * twice, and Strava's limit is short.
 */
const backfillOnce = (): Promise<BackfillReport> => {
  running ??= (async () => {
    try {
      return await backfillActivities();
    } finally {
      running = null;
    }
  })();

  return running;
};

export {backfillOnce};
