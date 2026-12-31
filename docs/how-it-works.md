# How Statva works

Statva reads your activities from Strava, keeps its own copy, and adds what Strava does not track. This page is about how
its parts fit together, and what happens when one of them fails. What the app can do is in the [README](../README.md),
and every rule and field is in [SPECS.md](../SPECS.md), section 11 for the server.

## The parts

```
 Strava                          Vercel                                 The browser, or the
 ┌──────────────┐               ┌───────────────────────────┐          app on a phone
 │ its API      │◀──reads───────│ /api/sync     every visit │          ┌──────────────────┐
 │              │◀──changes─────│ /api/activity one ride    │◀─────────│ the pages (src/) │
 │              │◀──login───────│ /api/auth                 │          │ the last lists   │
 │              │◀──a few reads─│ /api/strava               │          │ (IndexedDB)      │
 │ its webhook  │───an event───▶│ /api/webhook              │          │ the app's files  │
 └──────────────┘               │ /api/store, /api/club     │          │ (sw/sw.js)       │
                                └─────────────┬─────────────┘          └────────┬─────────┘
                                              ▼                                 ▼
                                 Redis: activities, parts,          Open-Meteo (forecast), Komoot
                                 settings, Strava tokens            links, OpenStreetMap, map tiles
```

- **The functions** (`api/`) are the only part that talks to Strava or to Redis. They hold the tokens and the secrets, and
  every one but the login, the webhook and a shared ride needs the session cookie.
- **Redis** keeps a copy of every activity, so the pages read Strava as little as possible. Each rider's data sits under
  their own prefix, added by the server. SPECS.md 11.5 lists the names.
- **The pages** (`src/`) do the calculations. They show the lists kept on the device first, then ask for what changed.
- **Komoot** is read two ways: a pasted tour link straight from the browser, and the owner's planned tours through
  `/api/activity`, with a login set on the server.
- **The club's calendar** (pedalons.fr) and prendslaroue.fr's routes are read by the server.

There is no timer anywhere: something happens when Strava calls, or when a page is open.

## What happens when a ride comes in

1. You save it on Strava, which calls the webhook. These calls are not signed, so they come to an address only Strava was
   given, and nothing in them is believed: the event only says which activity to look at.
2. The server reads that activity from Strava and stores its summary, its details, its power figures (one more read, for a
   ride with a power meter) and its segments.
3. The first time it is read, your ride rules may name it and set its bike, on Strava too. A ride Statva uploaded itself (a
   merge, a copy) is left alone.
4. A page asks for new activities when it opens, and when you press Refresh. It then shows the ride.

A change or a deletion on Strava takes the same way: the activity is read again, and removed if Strava says it is gone.

**If the webhook did not get through**, the next visit catches up: a sync lists the last month again, stores what differs and
reads the details of what is new. It does not see two things: a deletion (run `prune-deleted-activities.mjs`), and a change
Strava's list does not show, like a note (press Refresh on the activity).

## What happens when a page opens

1. The service worker gives the app from the device, and the activities kept from the last visit show at once.
2. `/api/sync` asks Strava for what is new, then the page reads only what changed in Redis since its last read.
3. Without waiting, it asks for a **backfill**: a few older activities that lack details, then power, then the KOM hunt. One
   call does a little and stops.

The other pages ask once per visit, the KOM hunt's keeps asking while it is open. With no page open, the fill stands still.

Everything that writes activities or details goes through `api/_lib/changes.ts`, which notes when each one changed. That is
what lets a page read a few entries instead of several MB.

## Strava's limit

Strava counts the reads of the whole app, all riders together, per 15 minutes and per day. It says how many were used in each
answer, and Statva keeps that figure.

- **The backfill stops at 90%** of either limit, which leaves the rest to visits and the webhook.
- **At 100%**, Strava refuses. A sync keeps what it has read and stops. The KOM hunt's page waits for the next quarter hour.
- The 15 minutes start again on the quarter hour, the day at midnight UTC.

## When something is down

| Case                               | What happens                                                                                                   |
| ---------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| No network                         | The app opens on the activities of the last visit. The rest says "No connection to Statva"                     |
| Strava is down                     | Everything stored still shows, and Refresh says "Strava could not be reached". Changes on Strava fail          |
| Strava's limit is reached          | The same, but Refresh says "Up to date", even if a ride is waiting                                             |
| The API access lapses              | As when Strava is down, for good. A browser already logged in stays so, a new one can't log in (SPECS.md 11.6) |
| Strava refuses a merge             | Its file is kept, and a card on Activities offers to upload it again                                           |
| The webhook fails                  | Strava tries again a few times. Then the next visit catches up, as above                                       |
| Redis is down                      | The activities kept on the device show. Parts, costs and settings don't load, and nothing new is saved         |
| The functions fail                 | The login screen shows, though you are still logged in: a reload brings the app back once they answer          |
| Komoot refuses the kept session    | The server logs in again by itself. If that fails too, a pasted tour link still works                          |
| The club's site can't be read      | The last calendar read is kept                                                                                 |
| You remove Statva on Strava's site | The tokens are deleted, once Strava confirms it. Your data stays: Disconnect in Settings is what deletes it    |

## Where each part runs, and how it is updated

| Part                                | Runs on        | Updated by                                                                                  |
| ----------------------------------- | -------------- | ------------------------------------------------------------------------------------------- |
| Pages and functions                 | Vercel         | A push to `main`. An open page reloads into it, at once or when you come back to it         |
| The webhook's subscription          | Strava         | `node scripts/webhook-subscribe.mjs https://<your domain>`, again after a new client secret |
| Settings and secrets                | Vercel         | The project's settings, then a new deploy. `.env.example` explains each                     |
| The login on each browser           | A cookie       | Every visit starts its 400 days again. A new `SESSION_SECRET` logs everyone out             |
| The [scripts](../scripts/README.md) | Your Mac or PC | Nothing to deploy: they run from the checkout, on the live data                             |

After a deploy, `/api/auth/me` answers `{"error":"Not logged in"}` to a browser that isn't. An error 500 there means the
functions don't start. A missing setting only shows once you log in, and in the project's Logs on Vercel.

`npm run dev` shows the demo and touches nothing real. `npm run dev:real` works on the live data.

## When something looks wrong

| What you see                              | Where to look                                                                                          |
| ----------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| New rides only show after a visit         | `node scripts/webhook-subscribe.mjs`, with no address, shows the subscription. None: register it again |
| One activity is out of date               | Refresh on its page reads it from Strava again                                                         |
| A deleted activity is still there         | `node scripts/prune-deleted-activities.mjs`                                                            |
| Renaming fails                            | That login has no write access: log out, then log in with every box ticked                             |
| A ride rule did not apply                 | It only runs the first time an activity is read, never on one already stored                           |
| Nothing new at all                        | Strava's limit (Redis `strava:usage`), or its API access                                               |
| The KOM hunt does not move                | Keep its page open. It says when it waits for Strava's limit                                           |
| A push did not deploy, the build is green | Too many functions: 12 at most on Vercel's Hobby plan, which `npm test` checks                         |
| An open page shows old activities         | A write that skipped `changes.ts`                                                                      |
| A function fails                          | The project's Logs on Vercel                                                                           |

## Changing it

- **A new action goes into a function that exists**, because of those 12.
- **Every write of activities or details goes through `changes.ts`**, a script's too.
- **A new name in Redis** goes in one of the lists at the top of `api/_lib/sync.ts`: they say what the browser may read or
  write, and what Disconnect deletes.
- **Strava's ids stay strings**: they are bigger than a JavaScript number holds. `api/_lib/strava-ids.ts` reads them so.
- **An import in `api/` ends in `.js`**, as Vercel runs them as they are.
- **No real ride, place or name in the tests**: this repo is public.
