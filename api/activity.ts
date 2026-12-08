import {copyActivity} from './_lib/copy.js';
import {GEAR_ID, json, MAX_NAME} from './_lib/http.js';
import {
  discardMerge,
  MAX_PARTS,
  mergeActivities,
  MergeResult,
  pendingMerge,
  retryMerge,
  UploadError,
} from './_lib/merge.js';
import {gpxToolRoute, GpxToolError} from './_lib/gpx-tool.js';
import {canUseKomoot, komootTour, komootTours, KomootUnavailableError} from './_lib/komoot.js';
import {readSession} from './_lib/session.js';
import {isStravaId} from './_lib/strava-ids.js';
import {
  bookmarkedRides,
  bookmarkRide,
  readSharedRide,
  saveSharedRide,
  ShareError,
  unbookmarkRide,
  updateSharedRide,
} from './_lib/share.js';
import {changeActivity, refreshActivity} from './_lib/sync.js';

/**
 * One activity, and what Statva uploads from activities: a merge (?action=merge) and a copy to
 * another day (?action=copy); a planned ride shared by link (?action=share), the shared rides a
 * rider bookmarked (?action=bookmark), the owner's Komoot tours for it (?action=komoot) and a route
 * of prendslaroue.fr's GPX tool (?action=gpx). One function for all, as the Hobby plan allows 12
 * per deployment.
 */

// Reading up to 10 activities, uploading and waiting for Strava takes longer than the default 10
// seconds: vercel.json gives this function 60 (an exported maxDuration is not read for functions
// outside a framework).

// Notes are free text; this only keeps a request from being huge.
const MAX_NOTE = 10_000;

/** The id in the address (?id=): a Strava activity's, or a Komoot tour's. */
const activityIdOf = (request: Request): string | null => {
  const activityId = new URL(request.url).searchParams.get('id');

  return isStravaId(activityId) ? activityId : null;
};

const actionOf = (request: Request): string | null => new URL(request.url).searchParams.get('action');
const shareIdOf = (request: Request): string => new URL(request.url).searchParams.get('id') ?? '';

/** A shared ride changed behind the same link (?action=share&id=), by the rider who made it. */
const updateShare = async (request: Request, athleteId: string): Promise<Response> => {
  try {
    return (await updateSharedRide(shareIdOf(request), await request.json().catch(() => null), athleteId))
      ? json({ok: true})
      : json({error: 'No such ride, or its link has expired'}, 404);
  } catch (error) {
    if (error instanceof ShareError) return json({error: `A shared ride needs ${error.message}`}, 400);
    throw error;
  }
};

const uploadFailure = (error: unknown): Response => {
  if (error instanceof UploadError) return json({error: error.message}, error.status);
  throw error;
};

const mergeAnswer = (result: MergeResult): Response =>
  'refused' === result.outcome ? json(result, 409) : 'processing' === result.outcome ? json(result, 202) : json(result);

/**
 * Merges activities into a new one on Strava ({ids, name, gear_id, commute}), or uploads the
 * waiting merge again ({retry: true}) once its parts are deleted.
 */
const merge = async (request: Request, athleteId: string): Promise<Response> => {
  const body = (await request.json().catch(() => null)) as {
    ids?: unknown;
    name?: unknown;
    gear_id?: unknown;
    commute?: unknown;
    retry?: unknown;
  } | null;

  try {
    if (true === body?.retry) return mergeAnswer(await retryMerge(athleteId));

    const ids = Array.isArray(body?.ids) ? body.ids : [];
    const name = 'string' === typeof body?.name ? body.name.trim() : '';
    if (!ids.every(isStravaId) || ids.length > MAX_PARTS)
      return json({error: `Merge up to ${MAX_PARTS} activities`}, 400);
    if (0 === name.length || name.length > MAX_NAME) return json({error: 'A name is needed'}, 400);
    if ('string' !== typeof body?.gear_id || !GEAR_ID.test(body.gear_id)) return json({error: 'Unknown gear'}, 400);

    return mergeAnswer(
      await mergeActivities(athleteId, ids as string[], {name, gearId: body.gear_id, commute: true === body.commute}),
    );
  } catch (error) {
    return uploadFailure(error);
  }
};

// A day and a time of day, as the date and time inputs give them.
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const TIME = /^\d{2}:\d{2}$/;

/**
 * Copies a ride to another day and time ({date, time, gear_id, commute}: today at its own time,
 * with its own gear and commute flag by default), on Strava and in Statva.
 */
const copy = async (request: Request, athleteId: string, activityId: string): Promise<Response> => {
  const body = (await request.json().catch(() => null)) as {
    date?: unknown;
    time?: unknown;
    gear_id?: unknown;
    commute?: unknown;
  } | null;
  const date = body?.date ?? undefined;
  const time = body?.time ?? undefined;
  const gearId = body?.gear_id ?? undefined;
  const commute = body?.commute ?? undefined;
  if (
    (undefined !== date && ('string' !== typeof date || !DATE.test(date))) ||
    (undefined !== time && ('string' !== typeof time || !TIME.test(time)))
  )
    return json({error: 'A day as 2026-10-29 and a time as 08:05'}, 400);
  if (undefined !== gearId && ('string' !== typeof gearId || !GEAR_ID.test(gearId)))
    return json({error: 'Unknown gear'}, 400);
  if (undefined !== commute && 'boolean' !== typeof commute) return json({error: 'Commute is yes or no'}, 400);

  try {
    const result = await copyActivity(athleteId, activityId, {
      date: date as string | undefined,
      time: time as string | undefined,
      gearId: gearId as string | undefined,
      commute: commute as boolean | undefined,
    });

    return json(result, 'processing' === result.outcome ? 202 : 200);
  } catch (error) {
    return uploadFailure(error);
  }
};

/** The owner's planned Komoot tours, or one of them with its points (?action=komoot&id=). */
const komoot = async (request: Request, athleteId: string): Promise<Response> => {
  if (!canUseKomoot(athleteId)) return json({error: 'Komoot is not set up'}, 404);

  try {
    const id = activityIdOf(request);
    return json(null === id ? await komootTours() : await komootTour(Number(id)));
  } catch (error) {
    if (error instanceof KomootUnavailableError) return json({error: error.message}, 502);
    throw error;
  }
};

/** A route of prendslaroue.fr's GPX tool, with its points (?action=gpx&id=). */
const gpxTool = async (request: Request): Promise<Response> => {
  try {
    return json(await gpxToolRoute(new URL(request.url).searchParams.get('id') ?? ''));
  } catch (error) {
    if (error instanceof GpxToolError) return json({error: error.message}, 502);
    throw error;
  }
};

/**
 * The merge Strava refused, waiting for its parts to be deleted, or null (?action=merge); a
 * shared ride (?action=share&id=), for anyone with its link; the rider's bookmarked rides
 * still to come (?action=bookmark); a route of prendslaroue.fr's GPX tool (?action=gpx&id=).
 */
export const GET = async (request: Request): Promise<Response> => {
  if ('share' === actionOf(request)) {
    const ride = await readSharedRide(new URL(request.url).searchParams.get('id') ?? '');
    return null === ride ? json({error: 'No such ride, or its link has expired'}, 404) : json(ride);
  }

  const athleteId = readSession(request);

  if (null === athleteId) return json({error: 'Not logged in'}, 401);
  if ('komoot' === actionOf(request)) return await komoot(request, athleteId);
  if ('gpx' === actionOf(request)) return await gpxTool(request);
  if ('bookmark' === actionOf(request)) return json(await bookmarkedRides(athleteId));
  if ('merge' !== actionOf(request)) return json({error: 'Not found'}, 404);

  return json({pending: await pendingMerge(athleteId)});
};

/**
 * Fetches one activity from Strava again and stores it, for when the stored copy is out of date;
 * merges activities (?action=merge), copies one to another day (?action=copy), shares a
 * planned ride by link (?action=share) or bookmarks a shared one (?action=bookmark&id=).
 */
export const POST = async (request: Request): Promise<Response> => {
  const athleteId = readSession(request);

  if (null === athleteId) return json({error: 'Not logged in'}, 401);
  if ('merge' === actionOf(request)) return await merge(request, athleteId);
  if ('bookmark' === actionOf(request)) {
    return (await bookmarkRide(athleteId, shareIdOf(request)))
      ? json({ok: true})
      : json({error: 'No such ride, or its link has expired'}, 404);
  }
  if ('share' === actionOf(request)) {
    try {
      // The rider's own shared rides are bookmarked too.
      const id = await saveSharedRide(await request.json().catch(() => null), athleteId);
      await bookmarkRide(athleteId, id);
      return json({id});
    } catch (error) {
      if (error instanceof ShareError) return json({error: `A shared ride needs ${error.message}`}, 400);
      throw error;
    }
  }

  const activityId = activityIdOf(request);

  if (null === activityId) return json({error: 'Not found'}, 404);
  if ('copy' === actionOf(request)) return await copy(request, athleteId, activityId);

  const activity = await refreshActivity(athleteId, activityId);

  return null === activity ? json({error: 'Not found'}, 404) : json(activity);
};

/**
 * Renames an activity on Strava, moves it to other gear, or changes its description or private
 * note; or changes a shared ride behind its link (?action=share&id=).
 */
export const PUT = async (request: Request): Promise<Response> => {
  const athleteId = readSession(request);

  if (null === athleteId) return json({error: 'Not logged in'}, 401);
  if ('share' === actionOf(request)) return await updateShare(request, athleteId);

  const activityId = activityIdOf(request);
  const body = (await request.json().catch(() => null)) as {
    name?: unknown;
    gear_id?: unknown;
    description?: unknown;
    private_note?: unknown;
  } | null;

  if (null === activityId) return json({error: 'Not found'}, 404);

  let update: Record<string, string | boolean>;
  const note = (['description', 'private_note'] as const).find(key => undefined !== body?.[key]);
  if (undefined !== note) {
    const text = body?.[note];
    if ('string' !== typeof text || text.length > MAX_NOTE) return json({error: 'A note is text'}, 400);
    update = {[note]: text.trim()};
  } else if (undefined !== body?.gear_id) {
    if ('string' !== typeof body.gear_id || !GEAR_ID.test(body.gear_id)) return json({error: 'Unknown gear'}, 400);
    update = {gear_id: body.gear_id};
  } else {
    const name = 'string' === typeof body?.name ? body.name.trim() : '';
    if (0 === name.length || name.length > MAX_NAME) return json({error: 'A name is needed'}, 400);
    update = {name};
  }

  const result = await changeActivity(athleteId, activityId, update);
  // Strava refuses without write access: the rider logs in again to grant it.
  if ('denied' === result) return json({error: 'No write access'}, 403);
  if ('ignored' === result) return json({error: 'Strava kept it as it was'}, 422);

  return json(update);
};

/** Forgets the waiting merge and its file (?action=merge), or a bookmark (?action=bookmark&id=). */
export const DELETE = async (request: Request): Promise<Response> => {
  const athleteId = readSession(request);

  if (null === athleteId) return json({error: 'Not logged in'}, 401);
  if ('bookmark' === actionOf(request)) {
    await unbookmarkRide(athleteId, shareIdOf(request));
    return json({ok: true});
  }
  if ('merge' !== actionOf(request)) return json({error: 'Not found'}, 404);

  await discardMerge(athleteId);

  return json({ok: true});
};
