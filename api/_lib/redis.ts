import {Redis} from '@upstash/redis';
import {env} from './env.js';
import {countTraffic} from './traffic.js';

let client: Redis | null = null;

const redis = (): Redis => {
  const url = env('KV_REST_API_URL');
  const token = env('KV_REST_API_TOKEN');
  countTraffic('statva', url, token);

  // Plain answers: base64, this client's default, is up to a third bigger, and the month's bandwidth is capped.
  return (client ??= new Redis({url, token, responseEncoding: false}));
};

export {redis};
