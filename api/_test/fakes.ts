/**
 * A fake Upstash (its REST protocol: POST a command, or a list of commands for a
 * pipeline) and a fake Strava, behind one fetch, so the server code runs unchanged.
 */
type Hashes = Record<string, Record<string, string>>;

type FakeActivity = {id: number; start_date: string; [field: string]: unknown};

type FakeStrava = {
  activities: FakeActivity[];
  tokens: Record<number, boolean>;
  usage: {short: number; daily: number};
  limits: {short: number; daily: number};
  calls: string[];
  rateLimited: boolean;
  // Data streams by activity id, as Strava sends them with key_by_type.
  streams: Record<number, Record<string, {data: unknown[]}>>;
  // What was changed on Strava, in order.
  puts: Record<string, unknown>[];
  // Fields Strava answers for without changing them, as it may for what apps cannot write.
  ignoredFields: string[];
  // Files uploaded, with their form fields; an error makes Strava refuse the next ones.
  uploads: Record<string, string>[];
  uploadError: string | null;
  // Segments by id, as Strava sends one: its fastest times, and the rider's own best.
  segments: Record<string, Record<string, unknown>>;
};

// A publication on the fake club site, as its API sends it (only what the calendar reads).
type SitePublication = {
  type: string;
  status: string;
  deleted?: boolean;
  name: string;
  dateTime: string;
  timezone?: string;
  groupCount?: number | null;
  endPlace?: {name: string} | null;
};

const ENV = {
  STRAVA_CLIENT_ID: '1',
  STRAVA_CLIENT_SECRET: 'secret',
  STRAVA_ATHLETE_IDS: '42,7',
  SESSION_SECRET: 'session-secret',
  KV_REST_API_URL: 'https://fake.upstash.io',
  KV_REST_API_TOKEN: 'token',
};

const install = () => {
  const hashes: Hashes = {};
  const strings: Record<string, string> = {};
  // The club site: its publications, newest first, and every page asked for.
  const site: {publications: SitePublication[]; requests: string[]; down: boolean} = {
    publications: [],
    requests: [],
    down: false,
  };
  // Komoot's unofficial API: a login gives a session key, which stops working when revoked.
  const komoot = {logins: 0, session: 1, password: 'komoot-password'};
  const strava: FakeStrava = {
    activities: [],
    tokens: {},
    usage: {short: 0, daily: 0},
    limits: {short: 100, daily: 1000},
    calls: [],
    rateLimited: false,
    streams: {},
    puts: [],
    ignoredFields: [],
    uploads: [],
    uploadError: null,
    segments: {},
  };

  Object.assign(process.env, ENV);

  const run = ([command, key, ...args]: string[]): unknown => {
    const hash = (hashes[key] ??= {});

    switch (command.toLowerCase()) {
      case 'hset':
        for (let index = 0; index < args.length; index += 2) hash[args[index]] = args[index + 1];
        return args.length / 2;
      case 'hget':
        return hash[args[0]] ?? null;
      case 'hmget':
        return args.map(field => hash[field] ?? null);
      case 'hgetall':
        return Object.entries(hash).flat();
      case 'hkeys':
        return Object.keys(hash);
      case 'hlen':
        return Object.keys(hash).length;
      case 'hdel':
        return args.filter(field => delete hash[field]).length;
      case 'set':
        strings[key] = args[0];
        return 'OK';
      case 'get':
        return strings[key] ?? null;
      case 'del':
        return [key, ...args].filter(name => delete hashes[name] || delete strings[name]).length;
      default:
        throw new Error(`Fake Redis does not know ${command}`);
    }
  };

  const stravaResponse = (url: URL, init: RequestInit): Response => {
    const headers = {
      'x-readratelimit-usage': `${strava.usage.short},${strava.usage.daily}`,
      'x-readratelimit-limit': `${strava.limits.short},${strava.limits.daily}`,
    };
    const respond = (body: unknown, status = 200) => new Response(JSON.stringify(body), {status, headers});

    if ('/oauth/token' === url.pathname) {
      const body = JSON.parse(String(init.body));
      return respond({
        access_token: `access-${body.grant_type}`,
        refresh_token: 'refresh',
        expires_at: Date.now() / 1000 + 3600,
        athlete: {id: 42},
      });
    }
    if ('/oauth/deauthorize' === url.pathname) {
      strava.calls.push(url.pathname);
      return respond({});
    }

    strava.calls.push(url.pathname + url.search);
    if (strava.rateLimited) return respond({message: 'Rate Limit Exceeded'}, 429);
    strava.usage.short++;
    strava.usage.daily++;

    const athleteId = 42;
    if ('/api/v3/athlete' === url.pathname)
      return strava.tokens[athleteId] === false ? respond({}, 401) : respond({id: athleteId});

    if ('/api/v3/athlete/activities' === url.pathname) {
      const perPage = Number(url.searchParams.get('per_page') ?? 30);
      const after = url.searchParams.get('after');
      if (null !== after) {
        return respond(
          strava.activities
            .filter(({start_date}) => new Date(start_date).getTime() / 1000 > Number(after))
            .slice(0, perPage),
        );
      }
      const page = Number(url.searchParams.get('page') ?? 1);
      return respond(strava.activities.slice((page - 1) * perPage, page * perPage));
    }

    const segment = url.pathname.match(/^\/api\/v3\/segments\/(\d+)$/);
    if (null !== segment) {
      const found = strava.segments[segment[1]];
      return undefined === found ? respond({message: 'Record Not Found'}, 404) : respond(found);
    }

    const streams = url.pathname.match(/^\/api\/v3\/activities\/(\d+)\/streams$/);
    if (null !== streams) {
      const found = strava.streams[Number(streams[1])];
      return undefined === found ? respond({message: 'Record Not Found'}, 404) : respond(found);
    }

    const detail = url.pathname.match(/^\/api\/v3\/activities\/(\d+)$/);
    if (null !== detail && 'PUT' === init.method) {
      const activity = strava.activities.find(({id}) => id === Number(detail[1]));
      if (undefined === activity) return respond({message: 'Record Not Found'}, 404);
      const body = JSON.parse(String(init.body)) as Record<string, unknown>;
      Object.assign(
        activity,
        Object.fromEntries(Object.entries(body).filter(([key]) => !strava.ignoredFields.includes(key))),
      );
      strava.puts.push({id: activity.id, ...JSON.parse(String(init.body))});
      return respond(activity);
    }
    if (null !== detail) {
      const activity = strava.activities.find(({id}) => id === Number(detail[1]));
      return undefined === activity ? respond({message: 'Record Not Found'}, 404) : respond(activity);
    }

    return respond({message: 'Unknown'}, 404);
  };

  global.fetch = (async (input: string | URL | Request, init: RequestInit = {}) => {
    const url = new URL(String(input));

    if ('fake.upstash.io' === url.host) {
      // The client asks for every string in a reply to be base64-encoded, and decodes them.
      const encoded = 'base64' === new Headers(init.headers).get('Upstash-Encoding');
      const encode = (value: unknown): unknown =>
        Array.isArray(value)
          ? value.map(encode)
          : 'string' === typeof value && encoded
            ? Buffer.from(value).toString('base64')
            : value;
      const body = JSON.parse(String(init.body));
      const result = Array.isArray(body[0])
        ? body.map((command: string[]) => ({result: encode(run(command))}))
        : {result: encode(run(body))};
      return new Response(JSON.stringify(result));
    }

    if ('api.komoot.de' === url.host) {
      const given = Buffer.from(
        new Headers(init.headers).get('Authorization')?.split(' ')[1] ?? '',
        'base64',
      ).toString();
      const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), {status});
      if (url.pathname.startsWith('/v006/account/email/')) {
        if (`${decodeURIComponent(url.pathname.split('/')[4])}:${komoot.password}` !== given) return reply({}, 403);
        komoot.logins++;
        return reply({username: '7777', password: `key-${komoot.session}`, user: {displayname: 'Rider'}});
      }
      if (`7777:key-${komoot.session}` !== given) return reply({}, 401);
      if ('/v007/users/7777/tours/' === url.pathname)
        return reply({
          _embedded: {
            tours: [
              {
                id: 55,
                name: 'Samedi aller',
                distance: 118000,
                elevation_up: 1003,
                sport: 'racebike',
                date: '2026-11-01',
              },
            ],
          },
        });
      if ('/v007/tours/55' === url.pathname)
        return reply({
          name: 'Samedi aller',
          _embedded: {
            coordinates: {
              items: [
                {lat: 47.2, lng: -1.5, alt: 10, t: 0},
                {lat: 47.3, lng: -1.6, alt: 40, t: 9},
              ],
            },
          },
        });
      return reply({}, 404);
    }

    // One route of prendslaroue.fr's GPX tool, as its GPX file: a track, and a café on the way.
    if ('www.prendslaroue.fr' === url.host) {
      if ('/gpxtool/bb3e35d3-dcef-442e-ad69-93eef3d1c1d7/gpx' !== url.pathname)
        return new Response('No', {status: 404});
      return new Response(
        `<?xml version="1.0" encoding="UTF-8"?><gpx version="1.1"><wpt lat="47.3" lon="-1.6"><name>Caf&#233; de l&#39;&#233;glise</name></wpt>
<trk><name>NP-MU 3.2</name><trkseg><trkpt lat="47.229496" lon="-1.572533"><ele>12.5</ele></trkpt>
<trkpt lon="-1.5723031" lat="47.2293986"><ele>14</ele></trkpt><trkpt lat="47.2290" lon="-1.5720"/></trkseg></trk></gpx>`,
        {headers: {'Content-Type': 'application/gpx+xml'}},
      );
    }

    if ('www.pedalons.fr' === url.host) {
      site.requests.push(`${url.pathname}?page=${url.searchParams.get('page')}&size=${url.searchParams.get('size')}`);
      if (site.down) return new Response('Down', {status: 503});
      const page = Number(url.searchParams.get('page') ?? 0);
      const size = Number(url.searchParams.get('size') ?? 20);
      const publications = site.publications.slice(page * size, (page + 1) * size);
      return new Response(JSON.stringify({publications, total: site.publications.length, page, size}));
    }

    // An upload becomes an activity at once, starting when its file says, or is refused.
    if ('/api/v3/uploads' === url.pathname) {
      strava.calls.push(url.pathname);
      const form = init.body as FormData;
      const fields: Record<string, string> = {};
      for (const [key, value] of form.entries()) fields[key] = 'string' === typeof value ? value : await value.text();
      strava.uploads.push(fields);
      const id = 9000 + strava.uploads.length;
      if (null !== strava.uploadError) return new Response(JSON.stringify({id, error: strava.uploadError}));

      strava.activities.unshift({
        id,
        name: fields.name,
        sport_type: fields.sport_type,
        description: fields.description,
        commute: '1' === fields.commute,
        trainer: '1' === fields.trainer,
        external_id: fields.external_id,
        gear_id: null,
        start_date: fields.file.match(/<Id>(.*?)<\/Id>/)?.[1] ?? '',
      });
      return new Response(JSON.stringify({id, activity_id: id}));
    }

    return stravaResponse(url, init);
  }) as typeof fetch;

  /** Stores tokens for an athlete, as a login would. */
  const login = (athleteId: string) => {
    run([
      'hset',
      'strava_tokens',
      String(athleteId),
      JSON.stringify({access_token: 'access', refresh_token: 'refresh', expires_at: Date.now() / 1000 + 3600}),
    ]);
  };

  const read = (key: string): Record<string, unknown> =>
    Object.fromEntries(Object.entries(hashes[key] ?? {}).map(([field, value]) => [field, JSON.parse(value)]));

  return {hashes, strings, strava, site, komoot, login, read, run};
};

/** Activities as Strava lists them: newest first, ids growing with time. */
const makeActivities = (count: number): FakeActivity[] =>
  Array.from({length: count}, (_, index) => {
    const id = 1000 + count - index;
    const start = new Date(Date.UTC(2026, 0, 1) + (count - index) * 86400000);

    return {
      id,
      name: `Ride ${id}`,
      sport_type: 'Ride',
      start_date: start.toISOString(),
      distance: 30000,
      description: 'notes',
      // Sent by Strava with every activity, read by nothing here.
      resource_state: 3,
      utc_offset: 3600,
      upload_id: 9000 + id,
      segment_efforts: [{kom_rank: 1, name: 'heavy'}],
      laps: [{distance: 1}],
      map: {id: `a${id}`, summary_polyline: 'abc', polyline: 'abcdef'},
    };
  });

export {install, makeActivities};
