/**
 * Runs Statva on this computer against the real data: the page and the server functions
 * together, with the Vercel CLI. Sessions are signed with a secret of this computer's own,
 * made on the first run and kept in .session-secret.local (never committed), so the login
 * lasts from one run to the next: log in with Strava on the page, as on the live site.
 *
 * Writes go to the real store, as on the live site.
 *
 * Usage:
 *   npm run dev:real
 *   npm run dev:real -- --listen 3210
 */
import {spawn} from 'child_process';
import {randomBytes} from 'crypto';
import {existsSync, readFileSync, writeFileSync} from 'fs';

const SECRET_FILE = '.session-secret.local';

if (!existsSync(SECRET_FILE)) writeFileSync(SECRET_FILE, randomBytes(24).toString('hex'), {mode: 0o600});

const server = spawn('npx', ['vercel', 'dev', ...process.argv.slice(2)], {
  stdio: 'inherit',
  env: {
    ...process.env,
    VITE_REAL_DATA: '1',
    SESSION_SECRET: process.env.SESSION_SECRET ?? readFileSync(SECRET_FILE, 'utf8').trim(),
  },
});

server.on('exit', code => process.exit(code ?? 0));
