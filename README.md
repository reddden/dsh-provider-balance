# dsh-provider-balance

A DSH plugin: it shows your model
provider's wallet balance in a pill under the composer, and opens a panel with the spend and
quality numbers behind it.

[Русская версия](README.ru.md)

```
● 1 068 ₽ · 99,97 ¥
```

Click the pill for today's spend, the 7-day total, a 14-day sparkline, per-model and per-channel
breakdowns, cache share, interrupted requests, average latency, and a runway forecast.

## What it reads

| Data | Source | Where it goes |
|---|---|---|
| Wallet balances | `GET <baseUrl>/user/balance` (falling back to `/balance`) | numbers only, to the browser |
| Spend, models, channels, latency, status | `GET <baseUrl>/usage` — the provider's own request ledger | numbers only, to the browser |
| API key | DSH credential store, by the configured credential name | never leaves the Host |

Nothing is inferred from token counts: spend is the price the provider reports for each request.
The only computed figure is the runway, and the panel says so.

## Install

```
dsh plugin install dsh-provider-balance
```

Or, from the **Plugins** page, choose **Add plugin** and enter `dsh-provider-balance`, then
refresh the page. Installing from a local checkout also works: point **Add plugin** at this
directory.

Requires DSH `^0.2.3-alpha.2` and Node `^22.19.0 || >=24.0.0`. The bundle has no dependencies and
no build step.

## Configure

The plugin row accepts these fields. Every one is optional; the defaults target a plusvibeapi
deployment, so an empty config is valid.

```yaml
- insert:
    - id: provider-balance
      name: dsh-provider-balance
      config:
        # Profile route id to look up. Empty disables route discovery.
        provider: plusvibeapi
        # Billed gateway, including its API version segment.
        baseUrl: https://plusvibeapi.ru/v1
        # Credential name holding the gateway key.
        credential: PLUSVIBEAPI_API_KEY
        # Name shown in the panel header.
        label: plusvibeapi
        # Ledger path relative to baseUrl; empty disables analytics.
        usagePath: /usage
        # Balance endpoints tried under baseUrl, in order.
        balancePaths: ['/user/balance', '/balance']
        # Days of history the panel charts and totals (1-30).
        windowDays: 14
        # Idle refresh cadence in the browser, in seconds (30-3600).
        pollSeconds: 300
        # Amount below which the headline wallet is flagged.
        lowBalance: 300
        # Extra wallets shown beside the headline one.
        wallets:
          - id: deepseek
            label: DeepSeek
            baseUrl: https://api.deepseek.com
            credential: DEEPSEEK_API_KEY
            balancePaths: ['/user/balance']
```

Edit the row in your profile's `cordis.patch.yml`, or through **Plugins** → the bundle's
configuration. A plugin field is read when the plugin activates, so a change takes effect after
the profile recomposes; refresh the page afterwards.

### Point it at another provider

Set `provider` to your profile route id and `baseUrl` to that route's API base. Any gateway that
answers a DeepSeek-shaped balance (`balance_infos[]` with `total_balance` and `currency`) or a flat
`{ balance, currency }` works out of the box.

The ledger is provider-specific. If the gateway has no request ledger, set `usagePath: ''` and the
panel shows balances only — that is a supported configuration, not a degraded one.

### Why `provider` still matters

`provider` is a route id in your profile, not a vendor name. When it is set, the plugin looks that
route up to learn the real `baseUrl`, credential and display name, so renaming the route in your
profile does not require editing the plugin. The lookup tries the live `config` service first,
then the profile's own YAML files. If neither answers, the configured `baseUrl` is used directly —
the balances and the ledger keep working.

## Behaviour

- Reads on mount, every `pollSeconds`, and when the window regains focus. Clicking the pill reads
  immediately.
- The pill shows `loading` only while there is no answer at all. A missing route, a missing key, a
  rejected key and a network failure are four distinct visible states, never an endless spinner.
- Below `lowBalance` the pill is highlighted. A rejected key turns it red.
- Analytics are cached in the Host process for five minutes; the ledger is rate-limited.
- Colours and spacing are DSH theme tokens, so light and dark themes both apply.

## Limitations

- The ledger covers 30 days. Totals beyond that window are not available; the panel states the
  window it used.
- Cost per conversation is not computed: the provider's ledger does not associate a request with a
  DSH session.
- Currencies are not converted. Each wallet is shown in the currency the provider reports.
- The plugin reads a wallet, so a provider that exposes billing only through a web session (no
  bearer-token endpoint) cannot be supported.

## Security

- API keys stay in the Host. The browser calls one route, `GET /api/provider-balance`, which
  requires an authenticated DSH browser session.
- The response contains balances, aggregates, the provider label and the credential *name* — never
  a key, a token, or a request-level row.
- Nothing is written to disk by the plugin.

## Development

The bundle is plain ESM with no build step. `scripts/` holds local checks; they are not shipped in
the published package.

```sh
node scripts/check.mjs         # parsing, folding, route resolution, live wallet + ledger
node scripts/route.mjs         # runs the real apply() and the route handler end to end
node scripts/smoke-client.mjs  # renders the pill against every Host state
node scripts/live.mjs          # queries a running Host with a locally minted session cookie
```

`check.mjs` reads keys from `~/.dsh/.credentials.yaml` and skips the live section when they are
absent. `live.mjs` reads the same file to mint a browser-session cookie for `127.0.0.1`; it never
prints a secret and is meant only for debugging your own machine.

## Licence

MIT — see [LICENSE](LICENSE).
