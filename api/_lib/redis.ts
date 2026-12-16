import {Redis} from '@upstash/redis';
import {env} from './env.js';
import {countTraffic} from './traffic.js';

let client: Redis | null = null;

const redis = (): Redis => {
  const url = env('KV_REST_API_URL');
  const token = env('KV_REST_API_TOKEN');
  countTraffic('statva', url, token);

  return (client ??= new Redis({url, token}));
};

export {redis};
