/**
 * Read-only check against a running Host: mints the browser-session cookie from this machine's
 * profile credential and asks the live process what it actually serves.
 *
 * Local debugging tool only. It reads ~/.dsh/.credentials.yaml to reach your own localhost, never
 * prints a secret, and is not part of the published package.
 *
 * Run from the package root: node scripts/live.mjs [http://127.0.0.1:PORT]
 */
import { createHash, createHmac } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';

const origin = process.argv[2] ?? process.env.DSH_WEB_URL;
if (typeof origin !== 'string' || origin === '') {
  throw new Error('pass the Host URL, for example: node scripts/live.mjs http://127.0.0.1:3000');
}
const authority = new URL(origin).host;

const yaml = await readFile(join(homedir(), '.dsh', '.credentials.yaml'), 'utf8');
const secretText = /client-connection\/browser-session:\s*\n\s*kind:\s*grant\s*\n\s*payload:\s*\n\s*version:\s*\d+\s*\n\s*secret:\s*(\S+)/.exec(yaml)?.[1];
if (secretText === undefined) throw new Error('browser-session secret not found in ~/.dsh/.credentials.yaml');

const base64url = (buffer) => buffer.toString('base64').replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '');
const secret = Buffer.from(secretText.replaceAll('-', '+').replaceAll('_', '/'), 'base64');
const now = Date.now();
const body = base64url(Buffer.from(JSON.stringify({ version: 1, authority, issuedAt: now, expiresAt: now + 86400000 }), 'utf8'));
const value = `v1.${body}.${base64url(createHmac('sha256', secret).update(body).digest())}`;
const cookie = `${'dsh-auth-' + base64url(createHash('sha256').update(authority).digest())}=${value}`;

async function get(path) {
  const response = await fetch(origin + path, { headers: { cookie, accept: '*/*' }, redirect: 'manual' });
  return { status: response.status, text: await response.text(), type: response.headers.get('content-type') ?? '' };
}

const index = await get('/');
console.log('index:', index.status, index.type, 'bytes:', index.text.length);
if (index.status === 200) {
  const scripts = [...index.text.matchAll(/<script[^>]*src="([^"]+)"/g)].map((match) => match[1]);
  console.log('script srcs:', JSON.stringify(scripts));
  const modules = [...new Set([...index.text.matchAll(/"([^"]*client[^"]*\.js)"/g)].map((match) => match[1]))];
  console.log('client js mentions:', JSON.stringify(modules).slice(0, 600));
}

const api = await get('/api/provider-balance');
console.log('\napi:', api.status, api.type, 'bytes:', api.text.length);
if (api.status === 200) {
  const body = JSON.parse(api.text);
  console.log('keys:', Object.keys(body).join(', '));
  console.log('route:', JSON.stringify(body.route));
  console.log('settings:', JSON.stringify(body.settings));
  console.log('headline:', body.headline?.state, JSON.stringify(body.headline?.wallets));
  console.log('others:', JSON.stringify((body.others ?? []).map((wallet) => [wallet.id, wallet.state, wallet.wallets])));
  console.log('analytics:', body.analytics?.state, '| requests:', body.analytics?.requests, '| rub:', body.analytics?.rub === undefined ? undefined : Math.round(body.analytics.rub * 100) / 100);
  console.log('analytics blocks:', 'models=' + (body.analytics?.models?.length ?? '-'), 'routes=' + (body.analytics?.routes?.length ?? '-'), 'daily=' + (body.analytics?.daily?.length ?? '-'));
} else {
  console.log('body:', api.text.slice(0, 300));
}
