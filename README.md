# Statva 🛹

A training log on top of Strava, for riders who also look after their bikes.

Statva reads your activities from Strava and adds what Strava does not track: bike parts
and their wear, chain rotation, maintenance, FTP tests and running costs. It turns the lot
into a home page, stats, records and an explorer map.

**Try it without an account:** open your copy (or any running Statva) and choose
"Try the demo". It runs on two years of made-up rides.

![The home page: this week, the latest activities and the parts closest to wearing out](docs/screenshots/home.png)

## What it does

- **Home:** this week against last week, your latest activities drawn as route shapes,
  recent weeks day by day, and the parts closest to wearing out.
- **Activities:** search by name or by date ("2 nov", "2024-11-02"), filter by sport, gear
  and commute, choose and sort columns, merge a ride recorded in parts into one on Strava,
  or duplicate one to another day. Each activity has its own page with its map (stops and photos
  on it), key figures, heart rate zones, photos and notes; ⌘-click opens it on Strava.
- **Gear:** every bike part with its wear (chains by stint, cassettes over all their stints,
  tires, pads, battery), chain rotation with the next chain to fit, the history of every
  change, and the running cost per km; running shoes and their km too. Logging a change
  takes two taps.
- **Stats:** totals per sport and period, the yearly goal and your pace, Eddington, and
  charts for training load, volume and gear.
- **Records:** all-time totals, the hall of fame, Eddington by year, and the explorer tiles
  you have ridden, with the biggest square and the yard as Squadrats defines them.
- **KOM hunt:** the segments you have ridden, the closest to their fastest time first, with
  your records on top, your place where it is known, a search, filters and a map that shows the
  segment you click. It fills in over about a week, within Strava's limits.
- **Ride weather:** a Strava route, a Komoot tour or a route from prendslaroue.fr's GPX tool, ridden at your own pace (or a speed you
  pick) from a day and time, with stops, either way round, with the forecast at each part of the route
  when you get there and the wind as head or tail wind, like Epic Ride Weather. Advice on
  the best start, the wind's cost, rain and what to wear. Share it by link: a friend opens
  it without an account and can change the day, time, speed and direction. Bookmark a
  shared ride (yours are kept automatically) to find it under Upcoming rides. Log in again
  once to list your private routes; set `KOMOOT_EMAIL` and `KOMOOT_PASSWORD` to pick your
  planned Komoot tours instead of pasting links.
- **Club:** for riders in a club, its own page: attendance week by week, groups and their
  pace, session records, finish places, every route on one map.
- **Settings:** bikes, part limits, goal, heart rate, weight, club rules, language, labels.
- **On a phone:** installable as an app, with a tab bar you can also swipe through; a swipe down closes a dialog. It opens at
  once, even with no network, on the activities kept from the last visit.
  Export your data or disconnect from Strava (which deletes everything Statva holds).

The full feature list is in [SPECS.md](SPECS.md). How the parts fit together, and what happens when
one fails, is in [How Statva works](docs/how-it-works.md).

## Screenshots

All taken on the demo's made-up rides.

| Activities | One activity |
|---|---|
| ![The activities list with its filters and columns](docs/screenshots/activities.png) | ![An activity with its map, power and heart rate zones](docs/screenshots/activity.png) |

| Gear | Stats |
|---|---|
| ![A bike's parts, their wear and the history of changes](docs/screenshots/bike.png) | ![Totals, the yearly goal, Eddington and training charts](docs/screenshots/stats.png) |

| Records | On a phone |
|---|---|
| ![All-time totals and year by year charts](docs/screenshots/records.png) | <img src="docs/screenshots/phone-home.png" alt="Home on a phone, with the floating tab bar" width="48%"> <img src="docs/screenshots/phone-activities.png" alt="The activities list on a phone" width="48%"> |

## Run your own copy

Statva runs on Vercel (the pages and a few server functions) with an Upstash Redis
database. Both have free plans that are enough for a few riders.

1. **Create a Strava API app** at <https://www.strava.com/settings/api>. Note its client id
   and client secret, and set "Authorization Callback Domain" to the domain your copy will
   use. Strava now asks API developers for a paid Strava subscription. Without it, Statva
   keeps showing what it has stored, but stops syncing and can't log in a new browser.

2. **Deploy to Vercel:**

   [![Deploy with Vercel](https://vercel.com/button)](https://vercel.com/new/clone?repository-url=https%3A%2F%2Fgithub.com%2FValentinMumble%2Fstatva&env=STRAVA_CLIENT_ID,STRAVA_CLIENT_SECRET,STRAVA_ATHLETE_IDS,SESSION_SECRET&envDescription=Strava%20app%20credentials%2C%20who%20may%20log%20in%2C%20and%20a%20random%20cookie%20secret&envLink=https%3A%2F%2Fgithub.com%2FValentinMumble%2Fstatva%2Fblob%2Fmain%2F.env.example&project-name=statva)

   It asks for four settings, all explained in [.env.example](.env.example):
   - `STRAVA_CLIENT_ID` and `STRAVA_CLIENT_SECRET`, from step 1;
   - `STRAVA_ATHLETE_IDS`, your Strava athlete id (the number in your profile URL), and
     those of anyone else allowed to log in, separated by commas;
   - `SESSION_SECRET`, any long random string, for example from `openssl rand -base64 32`.

3. **Add the database:** in the Vercel project, open Storage and add Upstash for Redis.
   It sets `KV_REST_API_URL` and `KV_REST_API_TOKEN` for you. Redeploy once it is added.

4. **Log in** with "Connect with Strava". The first visit pages in your activity history,
   then fetches the details of a few activities on every visit, within Strava's limits.

5. **Register the webhook**, so new activities arrive without a visit. From a clone of the
   repo, with the same settings in `.env.local`:

   ```bash
   node scripts/webhook-subscribe.mjs https://your-domain
   ```

   Strava gets an address only it knows, made from the client secret: run it again if you
   change that secret.

### Riding with friends

A new Strava API app can only be used by its owner. From its settings page you can raise
that to 10 athletes without a review; beyond that Strava reviews the app. Strava's read
limit is shared by everyone on the app: 100 calls per 15 minutes and 1,000 a day for a new
app, 200 and 2,000 after that upgrade. That is why Statva stores activities and fetches
details a little at a time.

Strava's API terms only allow showing a rider's data to that rider, so every rider sees
only their own activities.

## Develop

```bash
npm install
npm run dev
```

The dev server runs on the demo data, so it needs no account and no keys. Shared rides
(`/w/<id>`) open there too, read from statva.vumble.dev (`server.proxy` in `vite.config.ts`). To work against
your real data, run the page and the server functions together, then log in with Strava on the
page (it needs the Vercel CLI linked to your project, and your keys in `.env.local`):

```bash
npm run dev:real
```

Sessions are signed with a secret made on the first run (`.session-secret.local`, never
committed). What you change there changes your real data.

Checks (`lint` also checks the layout with Prettier; `npm run format` fixes it):

```bash
npm test
npm run lint
npm run build
```

### Layout

- `src/app/`: the screens, their theme and components.
- `src/models/`: every calculation (parts wear, Eddington, training load, explorer tiles,
  the dashboard), each with tests.
- `src/demo/`: the made-up rides behind the demo.
- `api/`: the server functions: Strava login, the Strava and database proxies, sync, the
  webhook, shared rides, Komoot and prendslaroue.fr routes. Secrets never reach the browser.
- `sw/sw.js`: the service worker that keeps the app on the device (the build adds its file list).
- `scripts/`: one-off jobs (find deleted activities, register the webhook, rewrite old entries).

## Your data

Statva stores your activities (as Strava sends them), your parts history, labels, FTP
tests, expenses and settings, in your copy's database, under your athlete id. The Strava
tokens stay on the server. Disconnecting from Settings deletes all of it. Removing Statva
from <https://www.strava.com/settings/apps> only deletes the tokens, so what is stored stays
readable.

## Licence

MIT, see [LICENSE](LICENSE).
