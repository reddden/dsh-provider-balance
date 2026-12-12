/**
 * Host half of the provider balance widget.
 *
 * Wallets are read here and nowhere else; the browser receives numbers, never keys. Two things
 * are produced for the Client: the current wallet balances, and a 30-day fold of the provider's
 * own request ledger (spend, per-model and per-channel totals, cache share, latency, status).
 *
 * Nothing is hardcoded to one vendor. `Config` is not exported on purpose: cordis passes the
 * row's `config` through unchanged when a plugin declares no schema, so this module normalizes
 * its own options and the bundle needs no dependency at all. The defaults target a plusvibeapi
 * deployment; any gateway with a DeepSeek-shaped balance endpoint can be pointed at instead.
 *
 * Route discovery is best effort and never gates the numbers. The route is looked up in the live
 * `config` service when the composition exposes it, then in the profile's own YAML files; when
 * neither answers, the configured `baseUrl` is used directly.
 *
 * @module dsh-provider-balance
 */
import { readFile, readdir } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';

export const inject = ['webServer', 'credentials'];

/** Route the Host serves; the Client asks this one endpoint for everything. */
const ENDPOINT = '/api/provider-balance';

/** Options used when the row's `config` omits a field. */
export const DEFAULTS = {
  /** Provider route id in the profile; empty disables route discovery. */
  provider: 'plusvibeapi',
  /** Base URL of the billed gateway, including its API version segment. */
  baseUrl: 'https://plusvibeapi.ru/v1',
  /** Credential name holding the gateway key. */
  credential: 'PLUSVIBEAPI_API_KEY',
  /** Name shown in the panel header. */
  label: 'plusvibeapi',
  /** Ledger path relative to `baseUrl`; empty disables analytics. */
  usagePath: '/usage',
  /** Balance endpoints tried under `baseUrl`, in order. */
  balancePaths: ['/user/balance', '/balance'],
  /** Extra wallets shown beside the headline one. */
  wallets: [],
  /** Days of history the panel charts and totals. */
  windowDays: 14,
  /** Idle refresh cadence in the browser. */
  pollSeconds: 300,
  /** Amount below which the headline wallet is flagged. */
  lowBalance: 300,
};

/** Provider keeps 30 days of request detail; anything longer only exists as a summary. */
const RETENTION_DAYS = 30;
/** Hard cap on rows the ledger returns per response. */
const PAGE_LIMIT = 200;
/** Analytics cache lifetime: the wallet moves slowly and the ledger is rate-limited. */
const CACHE_MS = 300000;
const REQUEST_TIMEOUT_MS = 15000;

function numeric(value) {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string' && value.trim() !== '' && Number.isFinite(Number(value))) return Number(value);
  return null;
}

function text(value, fallback) {
  return typeof value === 'string' && value.trim() !== '' ? value.trim() : fallback;
}

function bounded(value, fallback, min, max) {
  const parsed = numeric(value);
  if (parsed === null) return fallback;
  return Math.min(max, Math.max(min, parsed));
}

function originOf(url) {
  if (typeof url !== 'string' || url === '') return null;
  try {
    return new URL(url).origin;
  } catch {
    return null;
  }
}

function isoDay(ms) {
  return new Date(ms).toISOString().slice(0, 10);
}

/**
 * Normalize one extra wallet declaration.
 *
 * @returns {{ id: string, label: string, baseUrl: string, credential: string, paths: string[] } | null}
 */
function walletOf(entry, index) {
  if (entry === null || typeof entry !== 'object') return null;
  const baseUrl = text(entry.baseUrl, '');
  if (baseUrl === '') return null;
  const credential = text(entry.credential, '');
  if (credential === '') return null;
  const paths = Array.isArray(entry.balancePaths) && entry.balancePaths.length > 0
    ? entry.balancePaths.filter((path) => typeof path === 'string' && path !== '')
    : DEFAULTS.balancePaths;
  const label = text(entry.label, text(entry.id, `wallet-${index + 1}`));
  return {
    id: text(entry.id, label),
    label,
    baseUrl: baseUrl.replace(/\/+$/, ''),
    credential,
    paths,
  };
}

/**
 * Turn the row's raw `config` into the options this module uses.
 *
 * Every field is optional and independently defaulted, so a partial or malformed config degrades
 * one setting instead of failing activation.
 *
 * @param {unknown} raw the `config` mapping from the Loader row.
 * @returns {typeof DEFAULTS}
 */
export function resolveOptions(raw) {
  const config = raw !== null && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
  const wallets = Array.isArray(config.wallets)
    ? config.wallets.map(walletOf).filter((wallet) => wallet !== null)
    : DEFAULTS.wallets;
  const balancePaths = Array.isArray(config.balancePaths) && config.balancePaths.length > 0
    ? config.balancePaths.filter((path) => typeof path === 'string' && path !== '')
    : DEFAULTS.balancePaths;
  return {
    // An explicit empty string disables route discovery, so it is preserved rather than defaulted.
    provider: typeof config.provider === 'string' ? config.provider.trim() : DEFAULTS.provider,
    baseUrl: text(config.baseUrl, DEFAULTS.baseUrl).replace(/\/+$/, ''),
    credential: text(config.credential, DEFAULTS.credential),
    label: text(config.label, DEFAULTS.label),
    usagePath: typeof config.usagePath === 'string' ? config.usagePath.trim() : DEFAULTS.usagePath,
    balancePaths: balancePaths.length > 0 ? balancePaths : DEFAULTS.balancePaths,
    wallets,
    windowDays: Math.round(bounded(config.windowDays, DEFAULTS.windowDays, 1, RETENTION_DAYS)),
    pollSeconds: Math.round(bounded(config.pollSeconds, DEFAULTS.pollSeconds, 30, 3600)),
    lowBalance: bounded(config.lowBalance, DEFAULTS.lowBalance, 0, Number.MAX_SAFE_INTEGER),
  };
}

/**
 * Pull `providers:` blocks out of one Cordis YAML document without a YAML dependency.
 *
 * Only `id -> { baseURL, apiKeyEnv, api, displayName }` is needed, and profile files are ordinary
 * indented YAML, so a line walk is enough. Quoted values are unquoted.
 *
 * @returns {Record<string, { baseURL?: string, apiKeyEnv?: string, api?: string, displayName?: string }>}
 */
export function parseProviderBlocks(source) {
  const found = {};
  let base = -1;
  let current = null;
  for (const line of String(source).split(/\r?\n/)) {
    if (line.trim() === '' || line.trimStart().startsWith('#')) continue;
    const indent = line.length - line.trimStart().length;
    if (/^providers:\s*$/.test(line.trim())) {
      base = indent;
      current = null;
      continue;
    }
    if (base === -1) continue;
    if (indent <= base) {
      base = -1;
      current = null;
      continue;
    }
    if (indent === base + 2) {
      const head = line.trim().match(/^([A-Za-z0-9_.:@-]+):\s*$/);
      if (head !== null) {
        current = {};
        found[head[1]] = current;
        continue;
      }
    }
    if (current === null) continue;
    const field = line.trim().match(/^(baseURL|apiKeyEnv|api|displayName):\s*(.+)$/);
    if (field !== null && indent > base + 2) {
      current[field[1]] = field[2].trim().replace(/^['"]|['"]$/g, '');
    }
  }
  return found;
}

/** Directories whose `cordis*.yml` files declare provider routes. */
async function profileDirs() {
  const dirs = [];
  const current = process.env.DSH_PROFILE_DIR;
  if (typeof current === 'string' && current !== '') dirs.push(current);
  const home = process.env.DSH_HOME ?? join(homedir(), '.dsh');
  try {
    const entries = await readdir(join(home, 'profiles'), { withFileTypes: true });
    for (const entry of entries) {
      if (!entry.isDirectory()) continue;
      const dir = join(home, 'profiles', entry.name);
      if (!dirs.includes(dir)) dirs.push(dir);
    }
  } catch {
    // No profiles directory is not an error: the configured base URL still works.
  }
  return dirs;
}

/**
 * Read provider routes declared by the profile's YAML files.
 *
 * @returns {Promise<{ routes: Record<string, object>, error: string | null }>}
 */
export async function profileRoutes() {
  let dirs;
  try {
    dirs = await profileDirs();
  } catch (error) {
    return { routes: {}, error: error instanceof Error ? error.message : String(error) };
  }
  if (dirs.length === 0) return { routes: {}, error: 'no profile directory was found' };
  const merged = {};
  let read = 0;
  for (const dir of dirs) {
    for (const name of ['cordis.patch.yml', 'cordis.yml']) {
      let source;
      try {
        source = await readFile(join(dir, name), 'utf8');
      } catch {
        continue;
      }
      read += 1;
      Object.assign(merged, parseProviderBlocks(source));
    }
  }
  if (read === 0) return { routes: {}, error: 'the profile declares no cordis YAML files' };
  if (Object.keys(merged).length === 0) return { routes: {}, error: 'the profile declares no provider routes' };
  return { routes: merged, error: null };
}

/**
 * Read the live LLM provider routes from the running pi-ai adapter.
 *
 * `providers` is a volatile config field, so the synced config exposes it as a reference with
 * `get()`. The `config` service is not reachable from every composition, so this is only the
 * first of two sources.
 *
 * @returns {{ routes: Record<string, object>, error: string | null }}
 */
export function liveRoutes(ctx) {
  try {
    const config = ctx.config;
    if (config === undefined || config === null) return { routes: {}, error: 'the config service is not available to this plugin' };
    if (typeof config.resolveConfigByPackage !== 'function') return { routes: {}, error: 'the config service has no resolveConfigByPackage' };
    const synced = config.resolveConfigByPackage('@deepseek-ai/dsh-llm-pi-ai');
    if (synced === undefined || synced === null) return { routes: {}, error: 'the pi-ai adapter has no live activation' };
    const ref = synced.providers;
    if (ref === undefined || ref === null) return { routes: {}, error: 'the pi-ai config has no providers field' };
    const providers = typeof ref.get === 'function' ? ref.get() : ref;
    if (providers === null || typeof providers !== 'object') return { routes: {}, error: 'the providers field is not an object' };
    if (Object.keys(providers).length === 0) return { routes: {}, error: 'the pi-ai adapter declares no provider routes' };
    return { routes: providers, error: null };
  } catch (error) {
    return { routes: {}, error: error instanceof Error ? error.message : String(error) };
  }
}

/**
 * Pick the configured route out of a provider map: by `baseURL` origin first (survives a rename),
 * then by the configured provider id.
 *
 * @returns {{ id: string, profile: object } | null}
 */
function pickRoute(routes, options) {
  const origin = originOf(options.baseUrl);
  for (const [id, profile] of Object.entries(routes)) {
    if (profile === null || typeof profile !== 'object') continue;
    if (originOf(profile.baseURL) === origin) return { id, profile };
  }
  if (options.provider === '') return null;
  for (const [id, profile] of Object.entries(routes)) {
    if (profile === null || typeof profile !== 'object') continue;
    if (id === options.provider) return { id, profile };
  }
  return null;
}

/**
 * Resolve the billed gateway: the live config service, then the profile files, then the
 * configured defaults. The result is always usable, so neither the wallet nor the ledger depends
 * on discovery succeeding.
 *
 * @returns {Promise<{ found: boolean, source: 'config' | 'profile' | 'default', providerId: string | null, credential: string, baseUrl: string, label: string, usagePath: string, balancePaths: string[], error: string | null }>}
 */
export async function resolveTarget(ctx, options = DEFAULTS) {
  let picked = null;
  let source = 'config';
  let error = null;

  if (options.provider !== '') {
    const live = liveRoutes(ctx);
    picked = pickRoute(live.routes, options);
    error = live.error;
    if (picked === null) {
      const profile = await profileRoutes();
      picked = pickRoute(profile.routes, options);
      source = 'profile';
      error = picked === null ? [live.error, profile.error].filter(Boolean).join('; ') : null;
    }
  }

  if (picked === null) {
    return {
      found: false,
      source: 'default',
      providerId: null,
      credential: options.credential,
      baseUrl: options.baseUrl,
      label: options.label,
      usagePath: options.usagePath,
      balancePaths: options.balancePaths,
      error: error ?? (options.provider === '' ? 'route discovery is disabled' : null),
    };
  }
  const { id, profile } = picked;
  const baseUrl = text(profile.baseURL, options.baseUrl).replace(/\/+$/, '');
  return {
    found: true,
    source,
    providerId: id,
    credential: text(profile.apiKeyEnv, options.credential),
    baseUrl,
    label: text(profile.displayName, id),
    usagePath: options.usagePath,
    balancePaths: options.balancePaths,
    error: null,
  };
}

/**
 * Normalize a provider wallet payload to a wallet list.
 *
 * The common shape is `balance_infos[]` of `{ currency, total_balance, granted_balance,
 * topped_up_balance }` as decimal strings. A flat `{ balance, currency }` payload is accepted too,
 * so a provider-side change cannot blank the widget.
 *
 * @param {unknown} payload parsed JSON.
 * @returns {Array<{ currency: string, total: number, granted: number, toppedUp: number }>}
 */
export function walletsOf(payload) {
  if (payload === null || typeof payload !== 'object') return [];
  const infos = payload.balance_infos ?? payload.data?.balance_infos;
  const wallets = [];
  if (Array.isArray(infos)) {
    for (const info of infos) {
      const total = numeric(info?.total_balance);
      if (total === null) continue;
      const currency = typeof info?.currency === 'string' && info.currency.trim() !== ''
        ? info.currency.trim().toUpperCase()
        : 'USD';
      wallets.push({
        currency,
        total,
        granted: numeric(info?.granted_balance) ?? 0,
        toppedUp: numeric(info?.topped_up_balance) ?? 0,
      });
    }
  }
  if (wallets.length === 0) {
    const total = numeric(payload.balance ?? payload.data?.balance);
    if (total !== null) {
      const currency = typeof payload.currency === 'string' && payload.currency.trim() !== ''
        ? payload.currency.trim().toUpperCase()
        : 'USD';
      wallets.push({ currency, total, granted: 0, toppedUp: total });
    }
  }
  return wallets;
}

async function credentialOf(ctx, name) {
  try {
    const credential = await ctx.credentials.resolve(name);
    return typeof credential?.value === 'string' && credential.value !== '' ? credential.value : null;
  } catch {
    return null;
  }
}

/**
 * Read one wallet's balances.
 *
 * @returns {Promise<Record<string, unknown>>} a `state`-tagged result; never throws.
 */
export async function readWallet(ctx, target) {
  const apiKey = await credentialOf(ctx, target.credential);
  if (apiKey === null) {
    return {
      state: 'unconfigured',
      label: target.label,
      credential: target.credential,
      error: `${target.credential} is not configured`,
    };
  }
  const failures = [];
  for (const path of target.balancePaths) {
    let response;
    try {
      response = await fetch(target.baseUrl + path, {
        headers: { Authorization: `Bearer ${apiKey}`, Accept: 'application/json' },
        redirect: 'error',
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });
    } catch {
      failures.push(`${path}: unreachable`);
      continue;
    }
    if (!response.ok) {
      failures.push(`${path}: HTTP ${response.status}`);
      if (response.status === 401 || response.status === 403) {
        return { state: 'error', label: target.label, error: `${target.label} rejected the configured key` };
      }
      continue;
    }
    let payload;
    try {
      payload = await response.json();
    } catch {
      failures.push(`${path}: response is not JSON`);
      continue;
    }
    const wallets = walletsOf(payload);
    if (wallets.length === 0) {
      failures.push(`${path}: response has no numeric balance`);
      continue;
    }
    return {
      state: 'ready',
      label: target.label,
      available: payload?.is_available !== false,
      wallets,
      updatedAt: new Date().toISOString(),
    };
  }
  return { state: 'error', label: target.label, error: 'no balance endpoint answered', tried: failures };
}

/**
 * Collect the ledger for one window.
 *
 * The ledger pages newest-first, caps a page at 200 rows, and ignores `offset`, so paging walks
 * the `to` cursor backwards from the oldest row already seen. Rows sharing a millisecond can
 * repeat across pages, so rows are de-duplicated by request id and paging stops when a page adds
 * nothing new.
 *
 * @returns {Promise<Array<Record<string, unknown>>>} newest-first rows.
 */
export async function collectRange(apiKey, usageUrl, fromMs, toMs) {
  const seen = new Map();
  let cursor = toMs;
  for (let page = 0; page < 20; page += 1) {
    const params = new URLSearchParams({
      limit: String(PAGE_LIMIT),
      from: new Date(fromMs).toISOString(),
      to: new Date(cursor).toISOString(),
    });
    let response;
    try {
      response = await fetch(`${usageUrl}?${params}`, {
        headers: { Authorization: `Bearer ${apiKey}`, Accept: 'application/json' },
        redirect: 'error',
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });
    } catch {
      break;
    }
    if (!response.ok) break;
    let payload;
    try {
      payload = await response.json();
    } catch {
      break;
    }
    const rows = Array.isArray(payload?.data) ? payload.data : [];
    if (rows.length === 0) break;

    let oldest = cursor;
    let added = 0;
    for (const row of rows) {
      const id = typeof row?.requestId === 'string' && row.requestId !== ''
        ? row.requestId
        : `${row?.createdAt}|${row?.model}|${row?.promptTokens}|${row?.completionTokens}`;
      if (!seen.has(id)) {
        seen.set(id, row);
        added += 1;
      }
      const created = typeof row?.createdAt === 'string' ? Date.parse(row.createdAt) : Number.NaN;
      if (Number.isFinite(created) && created < oldest) oldest = created;
    }

    // A short page ends the ledger; a page that added nothing would loop forever.
    if (rows.length < PAGE_LIMIT || added === 0 || oldest >= cursor || oldest <= fromMs) break;
    cursor = oldest;
  }
  return [...seen.values()].sort((a, b) => String(b?.createdAt).localeCompare(String(a?.createdAt)));
}

function percentile(values, share) {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const index = Math.min(sorted.length - 1, Math.max(0, Math.ceil(share * sorted.length) - 1));
  return sorted[index];
}

/**
 * Fold ledger rows into the numbers the panel shows.
 *
 * Every figure is measured: spend comes from the provider's own `priceRub`, latency and status
 * from its own fields. Only the runway is a projection, and the Client says so.
 *
 * @param {Array<Record<string, unknown>>} rows
 * @param {number} windowDays
 */
export function computeAnalytics(rows, windowDays) {
  const days = Math.max(1, Math.min(RETENTION_DAYS, Math.round(windowDays)));
  const nowMs = Date.now();
  const startMs = nowMs - (days - 1) * 86400000;
  const todayKey = isoDay(nowMs);

  const daily = new Map();
  for (let i = 0; i < days; i += 1) daily.set(isoDay(startMs + i * 86400000), { rub: 0, requests: 0 });

  const models = new Map();
  const routes = new Map();
  let rub = 0;
  let requests = 0;
  let interrupted = 0;
  let promptTokens = 0;
  let cacheReadTokens = 0;
  let completionTokens = 0;
  const latencies = [];
  let todayRub = 0;
  let weekRub = 0;
  const weekStartKey = isoDay(nowMs - 6 * 86400000);

  for (const row of rows) {
    if (row === null || typeof row !== 'object') continue;
    const createdAt = typeof row.createdAt === 'string' ? row.createdAt : '';
    const dayKey = createdAt.slice(0, 10);
    const price = numeric(row.priceRub) ?? 0;
    const isInterrupted = row.status !== undefined && row.status !== 'completed';

    rub += price;
    requests += 1;
    if (isInterrupted) interrupted += 1;
    if (dayKey === todayKey) todayRub += price;
    if (dayKey >= weekStartKey) weekRub += price;

    const bucket = daily.get(dayKey);
    if (bucket !== undefined) {
      bucket.rub += price;
      bucket.requests += 1;
    }

    const model = typeof row.model === 'string' && row.model !== '' ? row.model : 'unknown';
    const modelRow = models.get(model) ?? { model, requests: 0, rub: 0, interrupted: 0, latencyMs: 0, promptTokens: 0, cacheReadTokens: 0, completionTokens: 0 };
    modelRow.requests += 1;
    modelRow.rub += price;
    if (isInterrupted) modelRow.interrupted += 1;
    const latency = numeric(row.latencyMs);
    if (latency !== null) {
      modelRow.latencyMs += latency;
      latencies.push(latency);
    }
    modelRow.promptTokens += numeric(row.promptTokens) ?? 0;
    modelRow.cacheReadTokens += numeric(row.cacheReadTokens) ?? 0;
    modelRow.completionTokens += numeric(row.completionTokens) ?? 0;
    models.set(model, modelRow);

    const route = typeof row.route === 'string' && row.route !== '' ? row.route : '—';
    const routeRow = routes.get(route) ?? { route, requests: 0, rub: 0 };
    routeRow.requests += 1;
    routeRow.rub += price;
    routes.set(route, routeRow);

    promptTokens += numeric(row.promptTokens) ?? 0;
    cacheReadTokens += numeric(row.cacheReadTokens) ?? 0;
    completionTokens += numeric(row.completionTokens) ?? 0;
  }

  const burnPerDay = weekRub / 7;
  return {
    windowDays: days,
    retentionDays: RETENTION_DAYS,
    requests,
    rub,
    todayRub,
    weekRub,
    burnPerDay,
    rubPerRequest: requests === 0 ? null : rub / requests,
    daily: [...daily.entries()].map(([date, value]) => ({ date, rub: value.rub, requests: value.requests })),
    models: [...models.values()]
      .map((row) => ({
        ...row,
        rubPerRequest: row.requests === 0 ? null : row.rub / row.requests,
        avgLatencyMs: row.latencyMs === 0 ? null : Math.round(row.latencyMs / row.requests),
      }))
      .sort((a, b) => b.rub - a.rub),
    routes: [...routes.values()].sort((a, b) => b.rub - a.rub),
    tokens: { promptTokens, cacheReadTokens, completionTokens },
    cacheShare: promptTokens === 0 ? null : cacheReadTokens / promptTokens,
    interrupted,
    interruptedShare: requests === 0 ? null : interrupted / requests,
    avgLatencyMs: latencies.length === 0 ? null : Math.round(latencies.reduce((sum, value) => sum + value, 0) / latencies.length),
    p95LatencyMs: percentile(latencies, 0.95),
  };
}

/** Cached analytics payload; the ledger is rate-limited and changes slowly. */
let analyticsCache = null;

/**
 * Read the ledger for one resolved target.
 *
 * @returns {Promise<Record<string, unknown>>} a `state`-tagged result; never throws.
 */
export async function analyticsFor(ctx, target, windowDays) {
  if (target.usagePath === '') return { state: 'disabled', reason: 'usagePath is empty' };
  const usageUrl = `${target.baseUrl}${target.usagePath}`;
  const cacheKey = `${usageUrl}|${windowDays}`;
  if (analyticsCache !== null && analyticsCache.until > Date.now() && analyticsCache.key === cacheKey) {
    return analyticsCache.value;
  }
  const apiKey = await credentialOf(ctx, target.credential);
  if (apiKey === null) {
    return { state: 'unconfigured', reason: `${target.credential} is not configured` };
  }
  const toMs = Date.now();
  const fromMs = toMs - (RETENTION_DAYS - 1) * 86400000;
  const rows = await collectRange(apiKey, usageUrl, fromMs, toMs);
  if (rows.length === 0) {
    return { state: 'error', reason: 'the ledger returned no rows' };
  }
  const value = { state: 'ready', ...computeAnalytics(rows, windowDays), updatedAt: new Date().toISOString() };
  analyticsCache = { until: Date.now() + CACHE_MS, key: cacheKey, value };
  return value;
}

function send(res, status, body) {
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
  res.end(JSON.stringify(body));
}

/**
 * Register the Host route.
 *
 * @param ctx Host context with `webServer` and `credentials`.
 * @param rawConfig the Loader row's `config` mapping, passed through unvalidated.
 */
export function apply(ctx, rawConfig) {
  const options = resolveOptions(rawConfig);

  const dispose = ctx.webServer.register({
    kind: 'exact',
    path: ENDPOINT,
    handler: async (req, res) => {
      if (req.method !== 'GET' && req.method !== 'HEAD') {
        return send(res, 405, { ok: false, error: 'method not allowed' });
      }
      let windowDays = options.windowDays;
      try {
        const raw = new URL(req.url ?? '/', 'http://localhost').searchParams.get('days');
        const parsed = Number(raw);
        if (Number.isFinite(parsed) && parsed >= 1) windowDays = Math.min(RETENTION_DAYS, Math.round(parsed));
      } catch {
        windowDays = options.windowDays;
      }
      try {
        const target = await resolveTarget(ctx, options);
        const [headline, analytics, ...extras] = await Promise.all([
          readWallet(ctx, target),
          analyticsFor(ctx, target, windowDays),
          ...options.wallets.map((wallet) => readWallet(ctx, {
            baseUrl: wallet.baseUrl,
            credential: wallet.credential,
            label: wallet.label,
            balancePaths: wallet.paths,
          })),
        ]);
        return send(res, 200, {
          ok: true,
          headline,
          others: extras.map((wallet, index) => ({ id: options.wallets[index].id, ...wallet })),
          analytics,
          route: {
            found: target.found,
            source: target.source,
            provider: target.providerId,
            label: target.label,
            error: target.error,
          },
          settings: {
            windowDays,
            pollSeconds: options.pollSeconds,
            lowBalance: options.lowBalance,
          },
          updatedAt: new Date().toISOString(),
        });
      } catch {
        return send(res, 502, { ok: false, error: 'balance request failed' });
      }
    },
  });
  ctx.effect(() => dispose);
}
