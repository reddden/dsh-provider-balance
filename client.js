window.__ModuleLoader__.load({
  id: 'dsh-provider-balance',
  factory(require) {
    const React = require('react');
    const h = React.createElement;
    /** The docked composer clips its ancestors, so the panel is portaled to the document body. */
    let reactDom = null;
    try {
      reactDom = require('react-dom');
    } catch {
      reactDom = null;
    }

    /** Locale namespace owned by this widget. */
    const NS = 'provider-balance';
    /** Host route serving wallets plus the ledger analytics. */
    const ENDPOINT = '/api/provider-balance';
    /** Fallbacks used until the Host reports its settings. */
    const DEFAULT_POLL_SECONDS = 300;
    const DEFAULT_WINDOW_DAYS = 14;
    const DEFAULT_LOW_BALANCE = 300;

    const DICT = {
      en: {
        'label.loading': 'Balance …',
        'label.error': 'Balance unavailable',
        'label.notConfigured': 'Not configured',
        'label.name': 'provider',
        'panel.title': 'Provider balance',
        'panel.balance': 'Wallet',
        'panel.runway': 'at {burn}/day — about {days} days left',
        'panel.runwayUnknown': 'not enough history for a forecast',
        'panel.spentToday': 'Today',
        'panel.spentWeek': '7 days',
        'panel.spentWindow': '{days} days',
        'panel.byModel': 'By model',
        'panel.byRoute': 'By channel',
        'panel.latencyLabel': 'Latency',
        'panel.requests': '{count} req',
        'panel.latency': '{seconds}s avg',
        'panel.interrupted': '{share} interrupted',
        'panel.cache': 'Cache',
        'panel.cacheValue': '{share} of prompt tokens',
        'panel.retention': 'Detail is kept for {days} days; totals cover that window.',
        'panel.estimate': 'Spend is the provider-reported price of each request.',
        'action.refresh': 'Refresh',
        'action.close': 'Close',
        'note.failed': 'Could not read the balance.',
        'note.unavailable': 'account not funded',
        'note.noRoute': 'No matching provider route in this profile; using the configured base URL.',
        'note.noKey': 'The route is present but its credential is not set. Add the key in Settings → Models, or fix `credential` in the plugin config.',
        'note.noAnalytics': 'The provider returned no request ledger for this window.',
        'note.analyticsOff': 'Analytics are disabled: `usagePath` is empty.',
      },
      zh: {
        'label.loading': '余额 …',
        'label.error': '余额不可用',
        'label.notConfigured': '未配置',
        'label.name': '供应商',
        'panel.title': '供应商余额',
        'panel.balance': '钱包',
        'panel.runway': '按每日 {burn} — 约可用 {days} 天',
        'panel.runwayUnknown': '历史不足，无法预测',
        'panel.spentToday': '今日',
        'panel.spentWeek': '7 天',
        'panel.spentWindow': '{days} 天',
        'panel.byModel': '按模型',
        'panel.byRoute': '按通道',
        'panel.latencyLabel': '延迟',
        'panel.requests': '{count} 次',
        'panel.latency': '平均 {seconds}s',
        'panel.interrupted': '{share} 中断',
        'panel.cache': '缓存',
        'panel.cacheValue': '占提示词 {share}',
        'panel.retention': '明细保留 {days} 天，合计按该窗口计算。',
        'panel.estimate': '消耗取供应商返回的每次请求价格。',
        'action.refresh': '刷新',
        'action.close': '关闭',
        'note.failed': '无法读取余额。',
        'note.unavailable': '账户未充值',
        'note.noRoute': '此配置中没有匹配的路由，正在使用配置的 base URL。',
        'note.noKey': '路由存在，但未设置凭据。请在 设置 → 模型 中添加密钥，或修改插件配置中的 `credential`。',
        'note.noAnalytics': '供应商未提供该窗口的请求明细。',
        'note.analyticsOff': '分析已关闭：`usagePath` 为空。',
      },
      ru: {
        'label.loading': 'Баланс …',
        'label.error': 'Баланс недоступен',
        'label.notConfigured': 'Не настроен',
        'label.name': 'провайдер',
        'panel.title': 'Баланс провайдеров',
        'panel.balance': 'Кошелёк',
        'panel.runway': 'при {burn}/день — хватит примерно на {days} дн.',
        'panel.runwayUnknown': 'истории мало для прогноза',
        'panel.spentToday': 'Сегодня',
        'panel.spentWeek': '7 дней',
        'panel.spentWindow': '{days} дней',
        'panel.byModel': 'По моделям',
        'panel.byRoute': 'По каналам',
        'panel.latencyLabel': 'Задержка',
        'panel.requests': '{count} запр.',
        'panel.latency': '{seconds} с в среднем',
        'panel.interrupted': '{share} прервано',
        'panel.cache': 'Кэш',
        'panel.cacheValue': '{share} промпт-токенов',
        'panel.retention': 'Детализация хранится {days} дней; суммы — за это окно.',
        'panel.estimate': 'Расход — цена каждого запроса от провайдера.',
        'action.refresh': 'Обновить',
        'action.close': 'Закрыть',
        'note.failed': 'Не удалось прочитать баланс.',
        'note.unavailable': 'аккаунт не пополнен',
        'note.noRoute': 'В профиле нет подходящего маршрута; используется настроенный base URL.',
        'note.noKey': 'Маршрут есть, но его ключ не задан. Добавьте ключ в Настройки → Модели или исправьте `credential` в конфиге плагина.',
        'note.noAnalytics': 'Провайдер не отдал журнал запросов за это окно.',
        'note.analyticsOff': 'Аналитика отключена: `usagePath` пуст.',
      },
    };

    const CSS = [
      '.dpb-anchor{min-width:0;display:inline-flex;font-size:calc(var(--dsh-content-font-size-secondary,13px) - 1px)}',
      '.dpb-pill{box-sizing:border-box;display:inline-flex;align-items:center;gap:6px;padding:1px 8px;border:none;border-radius:var(--dsw-radius-sm);background:0 0;color:var(--dsw-alias-label-tertiary);font:inherit;font-variant-numeric:tabular-nums;line-height:20px;white-space:nowrap;max-width:100%;cursor:pointer}',
      '.dpb-pill:hover,.dpb-pill[aria-expanded=true]{background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-label-secondary)}',
      '.dpb-pill:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:1px}',
      '.dpb-pill[data-tone=warn]{color:var(--dsw-alias-state-warn-primary)}',
      '.dpb-pill[data-tone=error]{color:var(--dsw-alias-state-error-primary)}',
      '.dpb-pill svg{flex:none;width:14px;height:14px}',
      '.dpb-sep{color:var(--dsw-alias-separator-primary);margin:0 1px}',
      '.dpb-amount{font-weight:500;color:inherit}',
      '.dpb-amount[data-muted=true]{font-weight:400;color:var(--dsw-alias-label-tertiary)}',
      '.dpb-panel{position:fixed;z-index:1100;box-sizing:border-box;width:max-content;min-width:min(340px,100vw - 24px);max-width:min(460px,100vw - 24px);padding:14px 16px 12px;border-radius:var(--dsw-radius-lg);background:var(--dsw-specific-menu,var(--dsw-alias-bg-overlay));backdrop-filter:var(--dsw-menu-backdrop-filter);-webkit-backdrop-filter:var(--dsw-menu-backdrop-filter);box-shadow:var(--dsw-elevation-prominent);color:var(--dsw-alias-label-secondary);font-size:12px;line-height:18px;cursor:default}',
      '.dpb-head{display:flex;justify-content:space-between;align-items:baseline;gap:16px;color:var(--dsw-alias-label-primary);font-weight:500}',
      '.dpb-head-time{color:var(--dsw-alias-label-tertiary);font-weight:400;font-variant-numeric:tabular-nums}',
      '.dpb-rule{height:1px;margin:8px 0;background:var(--dsw-alias-separator-primary);opacity:.6}',
      '.dpb-hero{display:flex;align-items:baseline;gap:8px;flex-wrap:wrap}',
      '.dpb-hero-value{font-size:22px;line-height:26px;font-weight:600;color:var(--dsw-alias-label-primary);font-variant-numeric:tabular-nums}',
      '.dpb-hero-cur{color:var(--dsw-alias-label-tertiary)}',
      '.dpb-runway{color:var(--dsw-alias-label-tertiary);margin-top:2px}',
      '.dpb-spark{display:block;width:100%;height:44px;margin:8px 0 2px;color:var(--dsw-alias-brand-primary)}',
      '.dpb-grid{display:flex;gap:6px;margin:8px 0 2px}',
      '.dpb-cell{flex:1 1 0;min-width:0;padding:6px 8px;border-radius:var(--dsw-radius-sm);background:var(--dsw-alias-bg-subtle,rgba(127,127,127,.08))}',
      '.dpb-cell-label{color:var(--dsw-alias-label-tertiary);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
      '.dpb-cell-value{color:var(--dsw-alias-label-primary);font-weight:500;font-variant-numeric:tabular-nums;white-space:nowrap}',
      '.dpb-section{margin-top:10px}',
      '.dpb-section-title{color:var(--dsw-alias-label-tertiary);margin-bottom:4px}',
      '.dpb-row{display:flex;align-items:baseline;gap:8px;padding:2px 0;min-width:0}',
      '.dpb-row-name{flex:1 1 auto;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:var(--dsw-alias-label-secondary)}',
      '.dpb-row-num{flex:none;font-variant-numeric:tabular-nums;color:var(--dsw-alias-label-primary)}',
      '.dpb-row-meta{flex:none;color:var(--dsw-alias-label-tertiary);font-variant-numeric:tabular-nums}',
      '.dpb-row-bar{flex:none;width:44px;height:4px;border-radius:2px;background:var(--dsw-alias-separator-primary);overflow:hidden}',
      '.dpb-row-bar>i{display:block;height:100%;background:var(--dsw-alias-brand-primary)}',
      '.dpb-wallet{display:flex;justify-content:space-between;gap:12px;align-items:baseline}',
      '.dpb-wallet[data-off=true] .dpb-row-num{color:var(--dsw-alias-label-tertiary);font-weight:400}',
      '.dpb-note{margin:8px 0 0;color:var(--dsw-alias-label-tertiary);font-size:11px;line-height:15px}',
      '.dpb-error{margin:8px 0 0;color:var(--dsw-alias-state-error-primary)}',
      '.dpb-actions{display:flex;justify-content:flex-end;gap:8px;margin-top:10px}',
      '.dpb-btn{box-sizing:border-box;padding:3px 10px;border:1px solid var(--dsw-alias-separator-primary);border-radius:var(--dsw-radius-sm);background:0 0;color:var(--dsw-alias-label-secondary);font:inherit;cursor:pointer}',
      '.dpb-btn:hover{background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-label-primary)}',
      '.dpb-btn:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:1px}',
    ].join('');

    // ------------------------------------------------------------------ formatting

    function formatMoney(value, currency, compact) {
      if (typeof value !== 'number' || !Number.isFinite(value)) return '';
      const digits = compact && Math.abs(value) >= 100 ? 0 : 2;
      try {
        return new Intl.NumberFormat(undefined, {
          style: 'currency', currency, minimumFractionDigits: digits, maximumFractionDigits: digits,
        }).format(value);
      } catch {
        return value.toFixed(digits) + ' ' + currency;
      }
    }

    function formatNumber(value, digits) {
      if (typeof value !== 'number' || !Number.isFinite(value)) return '—';
      try {
        return new Intl.NumberFormat(undefined, { maximumFractionDigits: digits ?? 0 }).format(value);
      } catch {
        return String(Math.round(value));
      }
    }

    function formatClock(timestamp) {
      if (typeof timestamp !== 'string' || timestamp === '') return '';
      const date = new Date(timestamp);
      if (Number.isNaN(date.getTime())) return '';
      try {
        return date.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });
      } catch {
        return date.toISOString().slice(11, 16);
      }
    }

    function formatShare(share) {
      if (typeof share !== 'number' || !Number.isFinite(share)) return '—';
      return Math.round(share * 100) + '%';
    }

    /**
     * Pick the wallet a pill should show: the first currency, preferring a funded one. A provider
     * may report several currencies at once, and the funded one is the answer.
     */
    function pickWallet(wallet) {
      if (wallet === null || typeof wallet !== 'object') return null;
      const rows = Array.isArray(wallet.wallets) ? wallet.wallets : [];
      if (rows.length === 0) return null;
      const row = rows.find((item) => typeof item.total === 'number' && item.total !== 0) ?? rows[0];
      return { currency: row.currency, total: row.total, granted: row.granted };
    }

    /**
     * The Host reports one state per wallet: `ready`, `unconfigured` (no route or no key),
     * `disabled` (no ledger configured) or `error`. Only a missing answer is `loading`; a failed
     * read must never look like a pending one.
     */
    function walletState(wallet) {
      if (wallet === null || typeof wallet !== 'object') return 'loading';
      if (wallet.state === 'ready' && Array.isArray(wallet.wallets) && wallet.wallets.length > 0) return 'ready';
      if (wallet.state === 'unconfigured') return 'unconfigured';
      if (wallet.state === 'disabled') return 'disabled';
      return 'error';
    }

    // --------------------------------------------------------------------- charts

    /** Build a filled sparkline path set from the daily series. */
    function sparkline(daily, width, height) {
      const points = Array.isArray(daily) ? daily.map((day) => (typeof day.rub === 'number' ? day.rub : 0)) : [];
      if (points.length < 2) return null;
      const max = Math.max(...points, 0.0001);
      const stepX = width / (points.length - 1);
      const coords = points.map((value, index) => [
        index * stepX,
        height - (value / max) * (height - 4) - 2,
      ]);
      const line = coords.map(([x, y], index) => (index === 0 ? 'M' : 'L') + x.toFixed(1) + ' ' + y.toFixed(1)).join(' ');
      const area = line + ' L' + width.toFixed(1) + ' ' + height + ' L0 ' + height + ' Z';
      return { line, area };
    }

    // ------------------------------------------------------------------ positioning

    /**
     * Place the portaled panel above the pill, clamped to the viewport.
     * @returns {{ left: number, top: number } | null} null until both boxes are measurable.
     */
    function useAnchoredPanel(open, anchorRef, panelRef) {
      const [pos, setPos] = React.useState(null);
      React.useLayoutEffect(() => {
        if (!open) {
          setPos(null);
          return undefined;
        }
        let frame = 0;
        let attempts = 0;
        const measure = () => {
          frame = 0;
          const anchor = anchorRef.current;
          const panel = panelRef.current;
          if (anchor === null || panel === null) return;
          const anchorRect = anchor.getBoundingClientRect();
          const width = panel.offsetWidth;
          const height = panel.offsetHeight;
          if (!(width > 0 && height > 0)) {
            attempts += 1;
            if (attempts <= 20) place();
            return;
          }
          const margin = 8;
          const left = Math.min(
            Math.max(margin, anchorRect.right - width),
            Math.max(margin, window.innerWidth - width - margin),
          );
          let top = anchorRect.top - height - margin;
          if (top < margin) top = Math.min(anchorRect.bottom + margin, window.innerHeight - height - margin);
          setPos({ left: Math.round(left), top: Math.round(Math.max(margin, top)) });
        };
        const place = () => {
          if (typeof window.requestAnimationFrame !== 'function') {
            measure();
            return;
          }
          if (frame !== 0) window.cancelAnimationFrame(frame);
          frame = window.requestAnimationFrame(measure);
        };
        place();
        window.addEventListener('resize', place);
        return () => {
          window.removeEventListener('resize', place);
          if (frame !== 0) window.cancelAnimationFrame(frame);
        };
      }, [open, anchorRef, panelRef]);
      return pos;
    }

    // -------------------------------------------------------------------- widget

    function Coin() {
      return h('svg', { viewBox: '0 0 16 16', 'aria-hidden': true, focusable: 'false' },
        h('circle', { cx: 8, cy: 8, r: 6.25, fill: 'none', stroke: 'currentColor', strokeWidth: 1.4 }),
        h('path', {
          d: 'M6.1 11.6V4.4h2.5a2.2 2.2 0 0 1 0 4.4H6.1',
          fill: 'none', stroke: 'currentColor', strokeWidth: 1.4,
          strokeLinecap: 'round', strokeLinejoin: 'round',
        }));
    }

    function makeWidget() {
      function BalanceWidget(props) {
        const t = React.useCallback((key, params) => {
          const translate = typeof props.t === 'function' ? props.t : null;
          let value;
          if (translate !== null) {
            try {
              value = translate(key, params);
            } catch {
              value = undefined;
            }
          }
          if (typeof value !== 'string' || value === key) {
            const language = String(navigator.language || 'en').toLowerCase();
            const dict = language.startsWith('ru') ? DICT.ru : language.startsWith('zh') ? DICT.zh : DICT.en;
            value = dict[key] ?? DICT.en[key] ?? key;
          }
          if (params !== undefined && typeof params === 'object') {
            value = value.replace(/\{(\w+)\}/g, (match, name) => (name in params ? String(params[name]) : match));
          }
          return value;
        }, [props.t]);

        const [data, setData] = React.useState(null);
        const [error, setError] = React.useState(null);
        const [open, setOpen] = React.useState(false);
        const alive = React.useRef(true);
        const anchorRef = React.useRef(null);
        const panelRef = React.useRef(null);
        const pos = useAnchoredPanel(open, anchorRef, panelRef);

        React.useEffect(() => {
          alive.current = true;
          return () => { alive.current = false; };
        }, []);

        const read = React.useCallback(async () => {
          try {
            const response = await fetch(ENDPOINT, {
              credentials: 'same-origin',
              headers: { Accept: 'application/json' },
              cache: 'no-store',
            });
            const payload = await response.json().catch(() => null);
            if (!alive.current) return;
            if (!response.ok || payload === null || payload.ok !== true) {
              setError(payload?.error ?? 'HTTP ' + response.status);
              return;
            }
            setData(payload);
            setError(null);
          } catch {
            if (!alive.current) return;
            setError('network');
          }
        }, []);

        React.useEffect(() => {
          void read();
          const intervalId = window.setInterval(() => {
            if (document.visibilityState === 'visible') void read();
          }, DEFAULT_POLL_SECONDS * 1000);
          const onVisible = () => {
            if (document.visibilityState === 'visible') void read();
          };
          document.addEventListener('visibilitychange', onVisible);
          window.addEventListener('focus', onVisible);
          return () => {
            window.clearInterval(intervalId);
            document.removeEventListener('visibilitychange', onVisible);
            window.removeEventListener('focus', onVisible);
          };
        }, [read]);

        // Re-arm the poll when the Host reports a different cadence.
        const pollSeconds = typeof data?.settings?.pollSeconds === 'number' ? data.settings.pollSeconds : DEFAULT_POLL_SECONDS;
        React.useEffect(() => {
          if (pollSeconds === DEFAULT_POLL_SECONDS) return undefined;
          const intervalId = window.setInterval(() => {
            if (document.visibilityState === 'visible') void read();
          }, pollSeconds * 1000);
          return () => window.clearInterval(intervalId);
        }, [pollSeconds, read]);

        React.useEffect(() => {
          if (!open) return undefined;
          const onPointerDown = (event) => {
            const target = event.target;
            if (!(target instanceof Node)) return;
            if (anchorRef.current?.contains(target) === true) return;
            if (panelRef.current?.contains(target) === true) return;
            setOpen(false);
          };
          const onKeyDown = (event) => {
            if (event.key === 'Escape') setOpen(false);
          };
          document.addEventListener('pointerdown', onPointerDown, true);
          document.addEventListener('keydown', onKeyDown);
          return () => {
            document.removeEventListener('pointerdown', onPointerDown, true);
            document.removeEventListener('keydown', onKeyDown);
          };
        }, [open]);

        const settings = data?.settings !== null && typeof data?.settings === 'object' ? data.settings : {};
        const lowBalance = typeof settings.lowBalance === 'number' ? settings.lowBalance : DEFAULT_LOW_BALANCE;
        const windowDays = typeof settings.windowDays === 'number' ? settings.windowDays : DEFAULT_WINDOW_DAYS;

        const headlineState = walletState(data?.headline);
        const headline = pickWallet(data?.headline);
        const headlineLabel = data?.headline?.label ?? data?.route?.label ?? t('label.name');
        const others = Array.isArray(data?.others) ? data.others : [];
        const firstOther = others.length > 0 ? others[0] : null;
        const firstOtherWallet = pickWallet(firstOther);
        const firstOtherState = walletState(firstOther);

        const textFor = (state, wallet) => {
          if (state === 'ready') return formatMoney(wallet.total, wallet.currency, true);
          if (state === 'unconfigured') return t('label.notConfigured');
          if (state === 'error') return t('label.error');
          return t('label.loading');
        };

        const headlineText = textFor(headlineState, headline);
        const otherText = firstOther === null ? null : textFor(firstOtherState, firstOtherWallet);

        const low = headlineState === 'ready' && headline.total < lowBalance;
        const tone = headlineState === 'error' || error !== null ? 'error' : low ? 'warn' : undefined;
        const aria = [
          headlineLabel + ' · ' + t('panel.title'),
          headlineText,
          firstOther === null ? null : firstOther.label + ' ' + otherText,
        ].filter(Boolean).join(' · ');

        const analytics = data?.analytics !== null && typeof data?.analytics === 'object' && data.analytics.state === 'ready'
          ? data.analytics
          : null;
        const analyticsOff = data?.analytics?.state === 'disabled';
        const currency = headlineState === 'ready' ? headline.currency : 'RUB';

        // ---- panel rows
        const rows = [];
        if (analytics !== null) {
          rows.push(h('div', { className: 'dpb-grid', key: 'grid' },
            h('div', { className: 'dpb-cell' },
              h('div', { className: 'dpb-cell-label' }, t('panel.spentToday')),
              h('div', { className: 'dpb-cell-value' }, formatMoney(analytics.todayRub, currency, true))),
            h('div', { className: 'dpb-cell' },
              h('div', { className: 'dpb-cell-label' }, t('panel.spentWeek')),
              h('div', { className: 'dpb-cell-value' }, formatMoney(analytics.weekRub, currency, true))),
            h('div', { className: 'dpb-cell' },
              h('div', { className: 'dpb-cell-label' }, t('panel.spentWindow', { days: analytics.windowDays })),
              h('div', { className: 'dpb-cell-value' }, formatMoney(analytics.rub, currency, true)))));

          const spark = sparkline(analytics.daily, 300, 44);
          if (spark !== null) {
            rows.push(h('svg', {
              className: 'dpb-spark', key: 'spark', viewBox: '0 0 300 44',
              preserveAspectRatio: 'none', 'aria-hidden': true,
            },
              h('path', { d: spark.area, fill: 'currentColor', opacity: 0.16 }),
              h('path', { d: spark.line, fill: 'none', stroke: 'currentColor', strokeWidth: 1.4, strokeLinejoin: 'round', strokeLinecap: 'round' })));
          }

          if (analytics.models.length > 0) {
            const maxModelRub = Math.max(...analytics.models.map((model) => model.rub), 0.0001);
            rows.push(h('div', { className: 'dpb-section', key: 'models' },
              h('div', { className: 'dpb-section-title' }, t('panel.byModel')),
              ...analytics.models.slice(0, 4).map((model) => h('div', { className: 'dpb-row', key: 'm-' + model.model },
                h('span', { className: 'dpb-row-name', title: model.model }, model.model),
                h('span', { className: 'dpb-row-meta' }, t('panel.requests', { count: model.requests })),
                h('span', { className: 'dpb-row-bar' }, h('i', { style: { width: Math.round((model.rub / maxModelRub) * 100) + '%' } })),
                h('span', { className: 'dpb-row-num' }, formatMoney(model.rub, currency, true))))));
          }

          if (analytics.routes.length > 1) {
            const maxRouteRub = Math.max(...analytics.routes.map((route) => route.rub), 0.0001);
            rows.push(h('div', { className: 'dpb-section', key: 'routes' },
              h('div', { className: 'dpb-section-title' }, t('panel.byRoute')),
              ...analytics.routes.slice(0, 4).map((route) => h('div', { className: 'dpb-row', key: 'r-' + route.route },
                h('span', { className: 'dpb-row-name' }, route.route),
                h('span', { className: 'dpb-row-meta' }, t('panel.requests', { count: route.requests })),
                h('span', { className: 'dpb-row-bar' }, h('i', { style: { width: Math.round((route.rub / maxRouteRub) * 100) + '%' } })),
                h('span', { className: 'dpb-row-num' }, formatMoney(route.rub, currency, true))))));
          }

          rows.push(h('div', { className: 'dpb-section', key: 'quality' },
            h('div', { className: 'dpb-row' },
              h('span', { className: 'dpb-row-name' }, t('panel.cache')),
              h('span', { className: 'dpb-row-num' }, t('panel.cacheValue', { share: formatShare(analytics.cacheShare) }))),
            h('div', { className: 'dpb-row' },
              h('span', { className: 'dpb-row-name' }, t('panel.latencyLabel')),
              h('span', { className: 'dpb-row-meta' }, t('panel.latency', { seconds: (analytics.avgLatencyMs === null ? '—' : (analytics.avgLatencyMs / 1000).toFixed(1)) })),
              h('span', { className: 'dpb-row-num' }, t('panel.interrupted', { share: formatShare(analytics.interruptedShare) })))));
        }

        rows.push(h('div', { className: 'dpb-section', key: 'wallets' },
          h('div', { className: 'dpb-section-title' }, t('panel.balance')),
          h('div', { className: 'dpb-wallet', 'data-off': headlineState !== 'ready' },
            h('span', { className: 'dpb-row-name' }, headlineLabel),
            h('span', { className: 'dpb-row-num' }, headlineState === 'ready'
              ? formatMoney(headline.total, headline.currency, false)
              : headlineText)),
          ...others.map((wallet) => {
            const state = walletState(wallet);
            const picked = pickWallet(wallet);
            return h('div', {
              className: 'dpb-wallet', key: 'w-' + wallet.id, 'data-off': state !== 'ready' || (picked !== null && picked.total <= 0),
            },
              h('span', { className: 'dpb-row-name' }, wallet.label ?? wallet.id),
              h('span', { className: 'dpb-row-num' }, state === 'ready'
                ? formatMoney(picked.total, picked.currency, false)
                : textFor(state, picked)));
          })));

        const runway = analytics !== null && analytics.burnPerDay > 0 && headlineState === 'ready' && headline.total > 0
          ? t('panel.runway', {
            burn: formatNumber(analytics.burnPerDay, 2) + ' ' + currency,
            days: Math.max(1, Math.round(headline.total / analytics.burnPerDay)),
          })
          : headlineState === 'ready' ? t('panel.runwayUnknown') : null;

        const panelContent = h('div', {
          ref: panelRef,
          className: 'dpb-panel',
          role: 'dialog',
          'aria-label': t('panel.title'),
          style: pos === null ? { left: 0, top: 0, visibility: 'hidden' } : { left: pos.left + 'px', top: pos.top + 'px' },
        },
          h('div', { className: 'dpb-head' },
            h('span', null, headlineLabel + ' · ' + t('panel.title')),
            h('span', { className: 'dpb-head-time' }, formatClock(data?.updatedAt ?? ''))),
          h('div', { className: 'dpb-rule', 'aria-hidden': true }),
          h('div', { className: 'dpb-hero' },
            h('span', { className: 'dpb-hero-value' }, headlineText),
            headlineState === 'ready' ? h('span', { className: 'dpb-hero-cur' }, headline.currency) : null),
          runway === null ? null : h('div', { className: 'dpb-runway' }, runway),
          ...rows,
          headlineState === 'unconfigured'
            ? h('p', { className: 'dpb-error' }, data?.route?.found === false ? t('note.noRoute') : t('note.noKey'))
            : null,
          headlineState === 'error' ? h('p', { className: 'dpb-error' }, data?.headline?.error ?? t('note.failed')) : null,
          error !== null ? h('p', { className: 'dpb-error' }, t('note.failed')) : null,
          analytics !== null
            ? h('p', { className: 'dpb-note' }, t('panel.retention', { days: analytics.retentionDays }) + ' ' + t('panel.estimate'))
            : analyticsOff
              ? h('p', { className: 'dpb-note' }, t('note.analyticsOff'))
              : headlineState === 'ready' ? h('p', { className: 'dpb-note' }, t('note.noAnalytics')) : null,
          h('div', { className: 'dpb-actions' },
            h('button', { type: 'button', className: 'dpb-btn', onClick: () => { void read(); } }, t('action.refresh')),
            h('button', { type: 'button', className: 'dpb-btn', onClick: () => setOpen(false) }, t('action.close'))));

        const panel = open === false
          ? null
          : reactDom !== null && typeof reactDom.createPortal === 'function'
            ? reactDom.createPortal(panelContent, document.body)
            : panelContent;

        return h('span', { className: 'dpb-anchor', ref: anchorRef, 'data-provider-balance': '' },
          h('button', {
            type: 'button',
            className: 'dpb-pill',
            'data-tone': tone,
            'aria-haspopup': 'dialog',
            'aria-expanded': open,
            'aria-label': aria,
            title: aria,
            onClick: () => setOpen((value) => !value),
          },
            h(Coin),
            h('span', { className: 'dpb-amount' }, headlineText),
            otherText === null ? null : h('span', { className: 'dpb-sep', 'aria-hidden': true }, '·'),
            otherText === null ? null : h('span', { className: 'dpb-amount', 'data-muted': 'true' }, otherText)),
          panel);
      }
      BalanceWidget.displayName = 'ProviderBalanceWidget';
      return BalanceWidget;
    }

    // ---------------------------------------------------------------------- apply

    function installStyles() {
      if (typeof document === 'undefined') return () => {};
      const selector = 'style[data-plugin-css="' + NS + '"]';
      if (document.querySelector(selector) !== null) return () => {};
      const tag = document.createElement('style');
      tag.dataset.plugin = 'dsh-provider-balance';
      tag.dataset.pluginCss = NS;
      tag.textContent = CSS;
      document.head.appendChild(tag);
      return () => {
        tag.remove();
      };
    }

    return {
      inject: ['slots', 'locale'],
      apply(ctx) {
        ctx.effect(() => installStyles());
        // `locale` is injected, so it is normally present; the guard keeps a profile without it
        // from blanking the slot instead of just losing translations.
        const locale = ctx.locale;
        if (locale !== undefined && locale !== null && typeof locale.register === 'function') {
          ctx.effect(() => locale.register(NS, DICT));
        }
        ctx.slots.inject('conversation.composer.dock', () => ctx.slots.register({
          name: 'conversation.composer.dock',
          id: 'provider-balance',
          order: 6,
          locale: NS,
        }, makeWidget()));
      },
    };
  },
});
