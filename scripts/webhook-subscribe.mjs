/**
 * Registers Statva's webhook with Strava, once per Strava app. Strava then calls
 * <url>/api/webhook/<key> whenever an activity is created, changed or deleted, or a rider
 * disconnects. The key makes it an address only Strava knows. Strava allows one subscription
 * per app, so the current one is replaced. To run again once the client secret was changed.
 *
 * Usage:
 *   node scripts/webhook-subscribe.mjs https://statva.example.com   # subscribe
 *   node scripts/webhook-subscribe.mjs                              # show the current one
 */
import {createHmac} from 'crypto';
import {loadEnv} from './env.mjs';

const env = loadEnv(['STRAVA_CLIENT_ID', 'STRAVA_CLIENT_SECRET']);
// Same as webhookVerifyToken() and webhookKey() in api/_lib/env.ts: the server recomputes them to check Strava's calls.
const derived = name => createHmac('sha256', env.STRAVA_CLIENT_SECRET).update(name).digest('hex').slice(0, 32);
const ENDPOINT = 'https://www.strava.com/api/v3/push_subscriptions';
const [, , origin] = process.argv;

const main = async () => {
  const credentials = new URLSearchParams({client_id: env.STRAVA_CLIENT_ID, client_secret: env.STRAVA_CLIENT_SECRET});

  const answer = await fetch(`${ENDPOINT}?${credentials}`);
  const current = await answer.json();

  if (!answer.ok) return console.log(`Strava refused: ${JSON.stringify(current)}`);

  if (undefined === origin) {
    return console.log(
      0 === current.length
        ? 'No subscription yet.'
        : // The key stays out of the terminal.
          current.map(({id, callback_url}) => `${id}  ${callback_url.replace(/(webhook\/).+/, '$1<key>')}`).join('\n'),
    );
  }

  for (const {id} of current) {
    const removed = await fetch(`${ENDPOINT}/${id}?${credentials}`, {method: 'DELETE'});

    if (!removed.ok) return console.log(`Strava kept the current one: ${removed.status}`);
  }

  const response = await fetch(ENDPOINT, {
    method: 'POST',
    body: new URLSearchParams({
      ...Object.fromEntries(credentials),
      callback_url: `${origin}/api/webhook/${derived('statva-webhook-address')}`,
      verify_token: derived('statva-webhook'),
    }),
  });
  const body = await response.json();

  console.log(response.ok ? `Subscribed: ${body.id}` : `Strava refused: ${JSON.stringify(body)}`);
};

main().catch(error => {
  console.error(error);
  process.exit(1);
});
