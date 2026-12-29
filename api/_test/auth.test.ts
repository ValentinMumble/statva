import {install} from './fakes.js';
import {readSession} from '../_lib/session.js';
import {GET as auth} from '../auth.js';
import {GET as strava} from '../strava.js';

const ORIGIN = 'https://statva.test';
const SCOPE = 'read,activity:read_all,profile:read_all';

const request = (path: string, cookie?: string) =>
  new Request(`${ORIGIN}${path}`, {headers: undefined === cookie ? {} : {cookie}});

const cookiesOf = (response: Response) => response.headers.getSetCookie().map(line => line.split(';')[0]);

/** Goes through the Strava login and returns the session cookie. */
const logIn = async (): Promise<string> => {
  const start = await auth(request('/api/auth/login'));
  const state = new URL(String(start.headers.get('Location'))).searchParams.get('state');
  const response = await auth(request(`/api/auth/callback?state=${state}&code=ok&scope=${SCOPE}`, cookiesOf(start)[0]));

  return String(cookiesOf(response).find(line => line.startsWith('statva_session=')));
};

describe('login', () => {
  it('sends the rider to Strava with a state and our callback', async () => {
    install();
    const location = new URL(String((await auth(request('/api/auth/login'))).headers.get('Location')));

    expect(location.origin + location.pathname).toBe('https://www.strava.com/oauth/authorize');
    expect(location.searchParams.get('redirect_uri')).toBe(`${ORIGIN}/api/auth/callback`);
    expect(location.searchParams.get('state')).toBeTruthy();
  });

  it('refuses a forged state and missing permissions', async () => {
    install();
    const start = await auth(request('/api/auth/login'));
    const state = new URL(String(start.headers.get('Location'))).searchParams.get('state');
    const stateCookie = cookiesOf(start)[0];

    const forged = await auth(request(`/api/auth/callback?state=forged&code=ok&scope=${SCOPE}`, stateCookie));
    const narrow = await auth(request(`/api/auth/callback?state=${state}&code=ok&scope=read`, stateCookie));

    expect(forged.headers.get('Location')).toBe('/?login=expired');
    expect(narrow.headers.get('Location')).toBe('/?login=scope');
  });

  it('refuses athletes who are not on the list, keeps nothing of theirs and hands their access back', async () => {
    const fake = install();
    process.env.STRAVA_ATHLETE_IDS = '7';

    const start = await auth(request('/api/auth/login'));
    const state = new URL(String(start.headers.get('Location'))).searchParams.get('state');
    const response = await auth(
      request(`/api/auth/callback?state=${state}&code=ok&scope=${SCOPE}`, cookiesOf(start)[0]),
    );

    expect(response.headers.get('Location')).toBe('/?login=not-allowed');
    expect(fake.read('strava_tokens')['42']).toBeUndefined();
    expect(fake.strava.calls).toContain('/oauth/deauthorize');
  });

  it('answers through the rewrite vercel.json makes of /api/auth/<step>', async () => {
    install();

    expect((await auth(request('/api/auth?step=me'))).status).toBe(401);
    expect((await auth(request('/api/auth?step=login'))).headers.get('Location')).toMatch(/^https:\/\/www.strava.com/);
    expect((await auth(request('/api/auth?step=nothing'))).status).toBe(404);
  });

  it('logs in an athlete on the list and stores their tokens', async () => {
    const fake = install();
    const session = await logIn();

    expect(fake.read('strava_tokens')['42']).toBeDefined();
    const me = await auth(request('/api/auth/me', session));
    expect(me.status).toBe(200);
    // Every visit starts the session over, so it lasts without logging in through Strava again.
    expect(me.headers.get('Set-Cookie')).toMatch(/^statva_session=42\./);
  });

  it('keeps the profile, and serves it when Strava does not answer', async () => {
    const fake = install();
    const session = await logIn();

    expect(await (await strava(request('/api/strava?path=athlete', session))).json()).toEqual({id: '42'});

    fake.strava.tokens[42] = false;
    const kept = await strava(request('/api/strava?path=athlete', session));
    expect(kept.status).toBe(200);
    expect(await kept.json()).toEqual({id: '42'});
  });

  it('takes no change asked by another site, or another vumble.dev app, with the session', async () => {
    install();
    const session = await logIn();
    const from = (site: string, method: string) =>
      readSession(new Request(`${ORIGIN}/api/store`, {method, headers: {cookie: session, 'sec-fetch-site': site}}));

    expect(from('same-origin', 'POST')).toBe('42');
    expect(from('none', 'POST')).toBe('42');
    for (const site of ['same-site', 'cross-site']) {
      for (const method of ['POST', 'PUT', 'DELETE']) expect(from(site, method)).toBeNull();
      // A link from elsewhere still opens.
      expect(from(site, 'GET')).toBe('42');
    }
  });

  it('refuses a missing or edited session', async () => {
    install();
    const session = await logIn();

    for (const cookie of [undefined, session.replace('statva_session=42', 'statva_session=43')]) {
      expect((await auth(request('/api/auth/me', cookie))).status).toBe(401);
      expect((await strava(request('/api/strava?path=athlete', cookie))).status).toBe(401);
    }
  });
});

describe('Strava proxy', () => {
  it('passes the app’s own calls with the stored token and only known parameters', async () => {
    const fake = install();
    const session = await logIn();

    const response = await strava(
      request('/api/strava?path=athlete/activities&page=2&per_page=30&access_token=x', session),
    );

    expect(response.status).toBe(200);
    expect(fake.strava.calls.at(-1)).toBe('/api/v3/athlete/activities?page=2&per_page=30');
  });

  it('lets an activity’s photos through, at a given size', async () => {
    const fake = install();
    const session = await logIn();

    await strava(request('/api/strava?path=activities/12/photos&size=1000&photo_sources=true', session));

    expect(fake.strava.calls.at(-1)).toBe('/api/v3/activities/12/photos?size=1000&photo_sources=true');
  });

  it('lets an activity’s points through, for its stops', async () => {
    const fake = install();
    fake.strava.streams[12] = {time: {data: [0, 1]}};
    const session = await logIn();

    const response = await strava(
      request('/api/strava?path=activities/12/streams&keys=time,latlng,moving&key_by_type=true', session),
    );
    expect(response.status).toBe(200);
    expect(fake.strava.calls.at(-1)).toBe('/api/v3/activities/12/streams?keys=time%2Clatlng%2Cmoving&key_by_type=true');
  });

  it('lets the rider’s own saved routes through, never another athlete’s', async () => {
    const fake = install();
    const session = await logIn();

    await strava(request('/api/strava?path=athletes/42/routes&per_page=100', session));
    expect(fake.strava.calls.at(-1)).toBe('/api/v3/athletes/42/routes?per_page=100');
    await strava(request('/api/strava?path=routes/3412345678901234567/streams', session));
    expect(fake.strava.calls.at(-1)).toBe('/api/v3/routes/3412345678901234567/streams');
  });

  it('refuses every other path', async () => {
    install();
    const session = await logIn();

    for (const path of [
      'athletes/99/routes',
      'activities/1/../../athlete',
      'uploads',
      'activities/1?x=1',
      'push_subscriptions',
    ]) {
      expect((await strava(request(`/api/strava?path=${encodeURIComponent(path)}`, session))).status).toBe(403);
    }
  });
});
