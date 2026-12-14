import {useEffect, useMemo, useState} from 'react';
import {useQuery, useQueryClient} from '@tanstack/react-query';
import {BackfillReport, NotLoggedInError} from '../api';
import {Segment, SegmentPlace} from '../models';
import {backfillOnce} from './backfill';
import {getFetcher} from './useFetcher';

const getSegments = getFetcher<Segment[]>('segments.get');
const getPlaces = getFetcher<Record<string, SegmentPlace>>('places.get');

const QUARTER_HOUR_MS = 15 * 60000;
// Between two calls that found something to read.
const NEXT_CALL_MS = 2000;
// Strava's 15-minute window opens again on the quarter hour: a little after it.
const AFTER_QUARTER_MS = 5000;
// After a call that failed (no network, the computer asleep, a server hiccup).
const RETRY_MS = 60000;

/** How the fill stands: what is still to read, and whether it waits for Strava's limit. */
type SegmentsFill = {activities: number; fastestTimes: number; waiting: boolean};

const untilNextQuarter = (now = Date.now()): number => QUARTER_HOUR_MS - (now % QUARTER_HOUR_MS) + AFTER_QUARTER_MS;

/**
 * The segments of the KOM hunt. While the page is open, the server keeps reading what is
 * missing (older activities, then each segment's fastest time), a little per call, and waits
 * for the next quarter hour when Strava's limit has no room left. A call that fails is tried
 * again a minute later.
 */
const useSegments = () => {
  const queryClient = useQueryClient();
  const {data: stored = [], isPending, isError} = useQuery({queryKey: ['segments'], queryFn: getSegments});
  const {data: places} = useQuery({queryKey: ['places'], queryFn: getPlaces});
  // Each segment with the rider's place on it, when it was read from Strava's page.
  const segments = useMemo(
    () => stored.map(segment => ({...segment, place: places?.[segment.id] ?? null})),
    [stored, places],
  );
  const [fill, setFill] = useState<SegmentsFill | null>(null);

  useEffect(() => {
    let stopped = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const pause = (milliseconds: number) => new Promise<void>(resolve => (timer = setTimeout(resolve, milliseconds)));

    const run = async () => {
      while (!stopped) {
        let report: BackfillReport;
        try {
          report = await backfillOnce();
        } catch (error) {
          // Logged out: the next visit carries on. Anything else passes, so the fill tries again.
          if (error instanceof NotLoggedInError) return;
          await pause(RETRY_MS);
          continue;
        }
        if (stopped) return;

        const {segments: progress} = report;
        if (null === progress) {
          // Details or power data of older activities come first, or Strava's limit stopped the call.
          await pause(0 < report.detailIds.length && !report.limited ? NEXT_CALL_MS : untilNextQuarter());
          continue;
        }

        if (progress.changed) await queryClient.invalidateQueries({queryKey: ['segments']});
        const done = 0 === progress.activitiesLeft && 0 === progress.komsLeft;
        const moving = progress.changed && !progress.limited;
        setFill(done ? null : {activities: progress.activitiesLeft, fastestTimes: progress.komsLeft, waiting: !moving});
        if (done) return;

        await pause(moving ? NEXT_CALL_MS : untilNextQuarter());
      }
    };
    void run();

    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [queryClient]);

  return {segments, isPending, isError, fill};
};

export {useSegments};
export type {SegmentsFill};
