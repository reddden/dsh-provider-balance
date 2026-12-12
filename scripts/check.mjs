/**
 * Local verification for dsh-provider-balance.
 *
 * Run from the package root: node scripts/check.mjs
 *
 * Keys are read from ~/.dsh/.credentials.yaml so they never need to be in the environment. The
 * route-discovery section points the profile lookup at temporary directories, which is how the
 * rename and absence cases are exercised without touching the real profile. The live section is
 * skipped when no key is configured. Nothing here ships in the published package.
 */
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  analyticsFor, collectRange, computeAnalytics, liveRoutes, parseProviderBlocks, profileRoutes,
  readWallet, resolveOptions, resolveTarget, walletsOf,
} from '../index.js';

/** Credentials from the local DSH home, keyed by name. */
async function localCredentials() {
  try {
    const source = await readFile(join(homedir(), '.dsh', '.credentials.yaml'), 'utf8');
    const refs = {};
    for (const [, name, value] of source.matchAll(/^\s{2}([A-Z0-9_]+):\s*(\S+)$/gm)) refs[name] = value;
    return refs;
  } catch {
    return {};
  }
}

const refs = await localCredentials();
const credentials = { resolve: async (name) => (refs[name] === undefined ? undefined : { value: refs[name] }), };
const noCredentials = { resolve: async () => undefined };

/** A Host context whose `config` accessor reports the supplied provider routes. */
function hostWith(routes) {
  return {
    credentials,
    config: { resolveConfigByPackage: (name) => (name === '@deepseek-ai/dsh-llm-pi-ai' ? { providers: { get: () => routes } } : undefined) },
  };
}

/** Point the profile lookup at a temporary directory holding one cordis.patch.yml. */
async function withProfile(source, run) {
  const dir = await mkdtemp(join(tmpdir(), 'dpb-'));
  const previousDir = process.env.DSH_PROFILE_DIR;
  const previousHome = process.env.DSH_HOME;
  try {
    if (source !== null) await writeFile(join(dir, 'cordis.patch.yml'), source, 'utf8');
    process.env.DSH_PROFILE_DIR = dir;
    process.env.DSH_HOME = join(dir, 'no-home');
    return await run(dir);
  } finally {
    if (previousDir === undefined) delete process.env.DSH_PROFILE_DIR;
    else process.env.DSH_PROFILE_DIR = previousDir;
    if (previousHome === undefined) delete process.env.DSH_HOME;
    else process.env.DSH_HOME = previousHome;
    await rm(dir, { recursive: true, force: true });
  }
}

const ROUTE_YAML = `- id: llm-pi-ai
  name: "@deepseek-ai/dsh-llm-pi-ai"
  config:
    providers:
      mygateway:
        displayName: My Gateway
        apiKeyEnv: MY_GATEWAY_KEY
        api: openai-completions
        baseURL: https://plusvibeapi.ru/v1
        models:
          - id: some-model
`;

console.log('— options');
console.log('  defaults:', JSON.stringify(resolveOptions(undefined)));
console.log('  partial:', JSON.stringify(resolveOptions({ label: 'Custom', windowDays: 999, pollSeconds: 1, wallets: 'nope' })));
console.log('  wallets:', JSON.stringify(resolveOptions({
  wallets: [
    { id: 'a', baseUrl: 'https://a.example', credential: 'A_KEY' },
    { id: 'b', label: 'B', baseUrl: 'https://b.example', credential: 'B_KEY', balancePaths: ['/bal'] },
    { broken: true },
    { id: 'c', baseUrl: 'https://c.example' },
  ],
}).wallets));
console.log('  garbage:', JSON.stringify(resolveOptions('not an object').label));

console.log('— YAML parsing');
console.log('  parsed:', JSON.stringify(parseProviderBlocks(ROUTE_YAML).mygateway));

console.log('— route resolution');
const defaults = resolveOptions(undefined);
console.log('  live config service:', JSON.stringify(await resolveTarget(hostWith({
  plusvibeapi: { baseURL: 'https://plusvibeapi.ru/v1', apiKeyEnv: 'PLUSVIBEAPI_API_KEY', displayName: 'plusvibeapi' },
}), defaults)));
await withProfile(ROUTE_YAML, async () => {
  console.log('  renamed, from profile file:', JSON.stringify(await resolveTarget({ config: undefined }, defaults)));
});
await withProfile(`- id: llm-pi-ai
  name: "@deepseek-ai/dsh-llm-pi-ai"
  config:
    providers:
      openai:
        apiKeyEnv: OPENAI_API_KEY
        baseURL: https://api.openai.com/v1
`, async () => {
  const target = await resolveTarget({ config: undefined }, defaults);
  console.log('  other provider only:', JSON.stringify({ found: target.found, source: target.source, baseUrl: target.baseUrl, error: target.error }));
});
await withProfile(null, async () => {
  const target = await resolveTarget({ config: undefined }, defaults);
  console.log('  no profile files:', JSON.stringify({ found: target.found, source: target.source, baseUrl: target.baseUrl, error: target.error }));
});
console.log('  discovery disabled:', JSON.stringify(await resolveTarget({ config: undefined }, resolveOptions({ provider: '' }))));
console.log('  routes from config:', JSON.stringify(liveRoutes(hostWith({ x: { baseURL: 'https://plusvibeapi.ru/v1' } }))));
console.log('  real profile files:', JSON.stringify((await profileRoutes()).error ?? Object.keys((await profileRoutes()).routes)));

console.log('— wallet states');
const liveTarget = await resolveTarget(hostWith({ plusvibeapi: { baseURL: 'https://plusvibeapi.ru/v1', apiKeyEnv: 'PLUSVIBEAPI_API_KEY' } }), defaults);
console.log('  ready:', JSON.stringify(await readWallet({ credentials }, liveTarget)));
console.log('  no credential:', JSON.stringify(await readWallet({ credentials: noCredentials }, liveTarget)));
console.log('  dead host:', JSON.stringify(await readWallet({ credentials }, { ...liveTarget, baseUrl: 'https://127.0.0.1:1/v1' })));

console.log('— wallet parsing');
console.log('  balance_infos:', JSON.stringify(walletsOf({ balance_infos: [{ currency: 'RUB', total_balance: '1085.76' }] })));
console.log('  two currencies:', JSON.stringify(walletsOf({ balance_infos: [{ currency: 'CNY', total_balance: '-0.02' }, { currency: 'USD', total_balance: '0.00' }] })));
console.log('  flat:', JSON.stringify(walletsOf({ balance: 10, currency: 'RUB' })));
console.log('  garbage:', JSON.stringify(walletsOf({ nope: true })));

console.log('— analytics fold (synthetic rows)');
const at = (daysAgo) => new Date(Date.now() - daysAgo * 86400000).toISOString();
const folded = computeAnalytics([
  { createdAt: at(0), model: 'a', route: 'r1', priceRub: 1.5, latencyMs: 1000, status: 'completed', promptTokens: 100, cacheReadTokens: 80, completionTokens: 10 },
  { createdAt: at(0), model: 'a', route: 'r2', priceRub: 0.5, latencyMs: 3000, status: 'interrupted', promptTokens: 100, completionTokens: 10 },
  { createdAt: at(3), model: 'b', route: 'r1', priceRub: 4, latencyMs: 9000, status: 'completed', promptTokens: 200, cacheReadTokens: 100, completionTokens: 20 },
], 14);
console.log('  requests:', folded.requests, 'rub:', folded.rub, 'today:', folded.todayRub, 'week:', folded.weekRub);
console.log('  models:', JSON.stringify(folded.models.map((m) => [m.model, m.requests, m.rub, m.avgLatencyMs])));
console.log('  cache share:', folded.cacheShare, 'interrupted share:', folded.interruptedShare, 'p95:', folded.p95LatencyMs);
console.log('  empty fold:', JSON.stringify(computeAnalytics([], 14).models));

console.log('— analytics without route discovery');
console.log('  disabled:', JSON.stringify(await analyticsFor({ credentials }, { ...liveTarget, usagePath: '' }, 14)));
console.log('  no key:', JSON.stringify(await analyticsFor({ credentials: noCredentials }, liveTarget, 14)));

console.log('— live ledger');
if (refs.PLUSVIBEAPI_API_KEY === undefined) {
  console.log('  skipped: PLUSVIBEAPI_API_KEY is not configured');
} else {
  const started = Date.now();
  const rows = await collectRange(refs.PLUSVIBEAPI_API_KEY, 'https://plusvibeapi.ru/v1/usage', Date.now() - 29 * 86400000, Date.now());
  console.log('  rows:', rows.length, 'in', Date.now() - started, 'ms');
  const live = await analyticsFor({ credentials }, liveTarget, 14);
  console.log('  state:', live.state, 'requests:', live.requests, 'rub:', Math.round(live.rub * 100) / 100);
  console.log('  today:', Math.round(live.todayRub * 100) / 100, 'week:', Math.round(live.weekRub * 100) / 100, 'burn/day:', Math.round(live.burnPerDay * 100) / 100);
  console.log('  models:', live.models.map((m) => `${m.model} n=${m.requests} rub=${Math.round(m.rub * 100) / 100}`).join(' | '));
  console.log('  routes:', live.routes.map((r) => `${r.route} n=${r.requests}`).join(' | '));
  console.log('  cached second call is same object:', (await analyticsFor({ credentials }, liveTarget, 14)) === live);
}
