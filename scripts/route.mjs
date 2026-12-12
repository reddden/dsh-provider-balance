/**
 * End-to-end check of the Host route: runs the real `apply`, captures the registered handler,
 * invokes it with a fake request, and prints the JSON body the browser would receive.
 * Run from the package root: node scripts/route.mjs
 */
import { readFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { apply, resolveOptions } from '../index.js';

const refs = {};
try {
  const source = await readFile(join(homedir(), '.dsh', '.credentials.yaml'), 'utf8');
  for (const [, name, value] of source.matchAll(/^\s{2}([A-Z0-9_]+):\s*(\S+)$/gm)) refs[name] = value;
} catch {
  console.log('no local credentials; the wallet section will report "unconfigured"');
}

const routes = new Map();
const effects = [];
const ctx = {
  credentials: { resolve: async (name) => (refs[name] === undefined ? undefined : { value: refs[name] }) },
  config: undefined,
  webServer: {
    register: (route) => {
      routes.set(route.path, route);
      return () => routes.delete(route.path);
    },
  },
  effect: (fn) => { effects.push(fn()); },
};

/** The same shape a Loader row supplies. */
const config = {
  provider: 'plusvibeapi',
  baseUrl: 'https://plusvibeapi.ru/v1',
  credential: 'PLUSVIBEAPI_API_KEY',
  label: 'plusvibeapi',
  wallets: [
    { id: 'deepseek', label: 'DeepSeek', baseUrl: 'https://api.deepseek.com', credential: 'DEEPSEEK_API_KEY' },
  ],
};

console.log('options:', JSON.stringify(resolveOptions(config)));
apply(ctx, config);
console.log('registered routes:', [...routes.keys()], '| effects:', effects.length);

const route = routes.get('/api/provider-balance');
if (route === undefined) throw new Error('route was not registered');

/** Invoke the handler and resolve with the status and parsed body. */
function call(method, url) {
  return new Promise((resolve, reject) => {
    let status = 0;
    const headers = {};
    const res = {
      writeHead: (code, extra) => { status = code; Object.assign(headers, extra ?? {}); },
      end: (body) => {
        const text = body === undefined ? '' : String(body);
        let parsed = null;
        try { parsed = JSON.parse(text); } catch { parsed = text; }
        resolve({ status, headers, body: parsed, bytes: text.length });
      },
    };
    Promise.resolve(route.handler({ method, url }, res)).catch(reject);
  });
}

const started = Date.now();
const answer = await call('GET', '/api/provider-balance');
console.log('status:', answer.status, '| bytes:', answer.bytes, '| elapsed ms:', Date.now() - started);
console.log('content-type:', answer.headers['content-type']);

const body = answer.body;
console.log('top-level keys:', Object.keys(body).join(', '));
console.log('route:', JSON.stringify(body.route));
console.log('settings:', JSON.stringify(body.settings));
console.log('headline:', body.headline?.state, body.headline?.label, JSON.stringify(body.headline?.wallets));
console.log('others:', JSON.stringify((body.others ?? []).map((wallet) => [wallet.id, wallet.state, wallet.label, wallet.wallets])));
console.log('analytics:', JSON.stringify({
  state: body.analytics?.state,
  reason: body.analytics?.reason,
  requests: body.analytics?.requests,
  rub: body.analytics?.rub === undefined ? undefined : Math.round(body.analytics.rub * 100) / 100,
  models: Array.isArray(body.analytics?.models) ? body.analytics.models.length : body.analytics?.models,
  routes: Array.isArray(body.analytics?.routes) ? body.analytics.routes.length : body.analytics?.routes,
  daily: Array.isArray(body.analytics?.daily) ? body.analytics.daily.length : body.analytics?.daily,
  cacheShare: body.analytics?.cacheShare,
  avgLatencyMs: body.analytics?.avgLatencyMs,
}));

console.log('— other methods and arguments');
console.log('POST:', JSON.stringify(await call('POST', '/api/provider-balance')));
const narrowed = await call('GET', '/api/provider-balance?days=7');
console.log('days=7 ->', narrowed.body.settings?.windowDays, '| analytics window:', narrowed.body.analytics?.windowDays);
const clamped = await call('GET', '/api/provider-balance?days=999');
console.log('days=999 ->', clamped.body.settings?.windowDays);
const nonsense = await call('GET', '/api/provider-balance?days=abc');
console.log('days=abc ->', nonsense.body.settings?.windowDays);

for (const dispose of effects) dispose();
console.log('routes after dispose:', [...routes.keys()].length);
