/**
 * Renders the pill against every Host state, so the visible text is checked rather than assumed.
 * Run from the package root: node scripts/smoke-client.mjs
 */
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';

const source = await readFile(new URL('../client.js', import.meta.url), 'utf8');

/** Load the client bundle in a sandbox and return its exported plugin. */
function load(makeReact) {
  let captured = null;
  const sandbox = {
    window: {
      __ModuleLoader__: { load: (definition) => { captured = definition; } },
      addEventListener: () => {}, removeEventListener: () => {},
      setInterval: () => 0, clearInterval: () => {},
      innerWidth: 1200, innerHeight: 800,
      requestAnimationFrame: () => 0, cancelAnimationFrame: () => {},
      sessionStorage: { getItem: () => null, setItem: () => {} },
      localStorage: { getItem: () => null, setItem: () => {} },
    },
    document: {
      addEventListener: () => {}, removeEventListener: () => {},
      querySelector: () => null,
      createElement: () => ({ dataset: {}, remove: () => {} }),
      head: { appendChild: () => {} }, body: {}, visibilityState: 'visible',
    },
    navigator: { language: 'ru-RU' },
    console, URL, URLSearchParams, Date, Math, Number, JSON, Array, Object, String, Set, Map, Intl, Promise,
  };
  sandbox.globalThis = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(source, sandbox, { filename: 'client.js' });
  if (captured === null) throw new Error('module loader never called');
  return captured.factory((name) => {
    if (name === 'react') return makeReact();
    if (name === 'react-dom') return { createPortal: (node) => node };
    throw new Error('unexpected require: ' + name);
  });
}

const plainReact = {
  createElement: (type, props, ...children) => ({ type, props, children }),
  useState: (value) => [value, () => {}],
  useRef: (value) => ({ current: value }),
  useEffect: () => {}, useLayoutEffect: () => {},
  useCallback: (fn) => fn, useMemo: (fn) => fn(),
};

// ---- registration
const plugin = load(() => plainReact);
console.log('inject services:', JSON.stringify(plugin.inject));
const registrations = [];
const localeDicts = [];
const effects = [];
plugin.apply({
  locale: { register: (ns, dicts) => { localeDicts.push([ns, Object.keys(dicts).length]); return () => {}; } },
  effect: (fn) => { effects.push(fn()); },
  slots: {
    inject: (key, cb) => { console.log('inject:', key); cb(); },
    register: (options, Component) => { registrations.push({ options, Component }); },
  },
});
const [first] = registrations;
console.log('slot:', first.options.name, '| id:', first.options.id, '| order:', first.options.order);
console.log('component:', first.Component.displayName, '| effects:', effects.length, '| locale dicts:', JSON.stringify(localeDicts));

// ---- render against each Host state
/** Render with the Host payload pre-seeded into the first `useState` slot. */
function render(payload) {
  const store = [];
  let cursor = 0;
  const seeded = {
    createElement: plainReact.createElement,
    useState: (initial) => {
      const index = cursor++;
      if (!(index in store)) store[index] = index === 0 ? payload : initial;
      return [store[index], (next) => { store[index] = typeof next === 'function' ? next(store[index]) : next; }];
    },
    useRef: (initial) => {
      const index = cursor++;
      if (!(index in store)) store[index] = { current: initial };
      return store[index];
    },
    useEffect: () => {}, useLayoutEffect: () => {},
    useCallback: (fn) => fn, useMemo: (fn) => fn(),
  };
  const scoped = load(() => seeded);
  const holder = [];
  scoped.apply({
    locale: { register: () => () => {} },
    effect: (fn) => fn(),
    slots: { inject: (key, cb) => cb(), register: (options, Component) => holder.push(Component) },
  });
  return holder[0]({ t: (key) => key });
}

/** The two pill amount labels, in document order. */
function pillText(tree) {
  const spans = tree.children[0].children.filter((child) => child !== null && typeof child === 'object' && child.type === 'span');
  return spans.map((span) => (span.children ?? []).join(''));
}

const settings = { windowDays: 14, pollSeconds: 300, lowBalance: 300 };
const readyAnalytics = {
  state: 'ready', windowDays: 14, retentionDays: 30, requests: 3, rub: 6, todayRub: 2, weekRub: 6,
  burnPerDay: 0.86, daily: [], models: [], routes: [], cacheShare: 0.45, interruptedShare: 0.33,
  avgLatencyMs: 4333, p95LatencyMs: 9000,
};

const cases = {
  loading: null,
  ready: {
    ok: true, route: { found: true, source: 'profile', provider: 'plusvibeapi', label: 'plusvibeapi', error: null },
    settings,
    headline: { state: 'ready', label: 'plusvibeapi', wallets: [{ currency: 'RUB', total: 1067.72 }] },
    others: [{ id: 'deepseek', state: 'ready', label: 'DeepSeek', wallets: [{ currency: 'CNY', total: 99.97 }, { currency: 'USD', total: 0 }] }],
    analytics: readyAnalytics,
    updatedAt: new Date().toISOString(),
  },
  'no extra wallet': {
    ok: true, route: { found: true, source: 'config', provider: 'plusvibeapi', label: 'plusvibeapi', error: null },
    settings,
    headline: { state: 'ready', label: 'plusvibeapi', wallets: [{ currency: 'RUB', total: 42 }] },
    others: [],
    analytics: readyAnalytics,
  },
  'analytics disabled': {
    ok: true, route: { found: false, source: 'default', provider: null, label: 'plusvibeapi', error: 'route discovery is disabled' },
    settings,
    headline: { state: 'ready', label: 'plusvibeapi', wallets: [{ currency: 'RUB', total: 42 }] },
    others: [],
    analytics: { state: 'disabled', reason: 'usagePath is empty' },
  },
  'renamed route, no key': {
    ok: true, route: { found: true, source: 'profile', provider: 'mygateway', label: 'My Gateway', error: null },
    settings,
    headline: { state: 'unconfigured', label: 'My Gateway', credential: 'MY_GATEWAY_KEY', error: 'MY_GATEWAY_KEY is not configured' },
    others: [{ id: 'deepseek', state: 'unconfigured', label: 'DeepSeek', credential: 'DEEPSEEK_API_KEY', error: 'DEEPSEEK_API_KEY is not configured' }],
    analytics: { state: 'unconfigured', reason: 'MY_GATEWAY_KEY is not configured' },
  },
  'no route at all': {
    ok: true, route: { found: false, source: 'default', provider: null, label: 'plusvibeapi', error: 'the config service is not available to this plugin' },
    settings,
    headline: { state: 'unconfigured', label: 'plusvibeapi', credential: 'PLUSVIBEAPI_API_KEY', error: 'PLUSVIBEAPI_API_KEY is not configured' },
    others: [],
    analytics: { state: 'unconfigured' },
  },
  'provider rejected key': {
    ok: true, route: { found: true, source: 'profile', provider: 'plusvibeapi', label: 'plusvibeapi', error: null },
    settings,
    headline: { state: 'error', label: 'plusvibeapi', error: 'plusvibeapi rejected the configured key' },
    others: [{ id: 'deepseek', state: 'error', label: 'DeepSeek', error: 'no balance endpoint answered' }],
    analytics: { state: 'error', reason: 'the ledger returned no rows' },
  },
  'low balance': {
    ok: true, route: { found: true, source: 'profile', provider: 'plusvibeapi', label: 'plusvibeapi', error: null },
    settings: { ...settings, lowBalance: 300 },
    headline: { state: 'ready', label: 'plusvibeapi', wallets: [{ currency: 'RUB', total: 12.5 }] },
    others: [],
    analytics: readyAnalytics,
  },
};

for (const [name, payload] of Object.entries(cases)) {
  const tree = render(payload);
  const spans = pillText(tree);
  console.log(`${name.padEnd(24)} pill: ${spans[0]}${spans.length > 1 ? ' · ' + spans[2] : ''}  tone=${tree.children[0].props['data-tone'] ?? '-'}`);
}
