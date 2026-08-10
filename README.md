# Island Engine D1 safe validation site

This is a static, GitHub Pages-compatible validation site for authorized testing of Island Engine build `150.1.96.29`. The current probe is `D1_SAFE_V2`.

It is deliberately **not** a credential-extraction exploit. The PoC hardcodes one read-only, always-registered Internal RPC canary:

```text
runtimeInfo.getIslandDomain()
```

The method returns Island's low-sensitivity deployment domain from memory. The site accepts only one of the fixed domains present in this build, immediately discards the value, and never displays, logs, stores, or transmits it. The site cannot select another RPC module or method and does not request a datastore, secret identifier, secret value, password, payment field, private key, or master key.

## Repository layout

- `/index.html` — inert control page with no JavaScript.
- `/poc/index.html` — manually triggered D1 validation page.
- `/poc/d1-safe-bridge-poc.js` — hardcoded, one-shot deterministic canary.
- `/robots.txt` — asks search engines not to index this test site.
- `/.nojekyll` — serves the files without Jekyll processing.

All asset references are relative, so the site works at a GitHub project URL such as:

```text
https://USERNAME.github.io/REPOSITORY/
https://USERNAME.github.io/REPOSITORY/poc/
```

## Deploy to GitHub Pages

1. Create a repository and upload the contents of this directory to the repository root.
2. Open **Settings -> Pages**.
3. Under **Build and deployment**, select **Deploy from a branch**.
4. Select the `main` branch and `/(root)`, then save.
5. Open the published root URL first. It should show `CONTROL_PAGE_LOADED`.
6. Open the published `/poc/` URL only in the authorized Island test browser/profile and confirm it shows `D1_SAFE_V2` before running it. If an older version appears, perform one hard refresh.

## Interpretation

- `PASS_CORE_INTERNAL_RPC`: the page completed a round trip to the always-registered Internal `runtimeInfo` getter. This dynamically confirms D1 routing without reading vault or policy data; the domain value is discarded.
- `RPC_ERROR_INCONCLUSIVE`: the bridge returned an error; successful canary execution was not confirmed. Stop.
- `SILENT_INDETERMINATE`: page messaging worked, but no matching bridge response arrived. This does not prove the bridge is absent. Stop.
- `RPC_UNEXPECTED_DISCARDED`: an unexpected response shape was discarded without inspection. Stop.
- `SELF_MESSAGE_FAILED_NO_RPC`: the page's own message check failed, so no Island RPC was sent.

## Safety properties

- No configurable module, method, parameters, destination, or data-exfiltration endpoint.
- No datastore, secret, master-key, tab-content, screenshot, or state-changing method.
- One Island RPC request only; no retry or automatic fallback. A separate page-only self-message cannot satisfy the Island proxy's request validator.
- Exact same-window, same-origin, session, sender, `error == null`, response type, and fixed-domain validation.
- The PoC does not read or write cookies, localStorage, sessionStorage, IndexedDB, or result persistence. The injected Island proxy may independently write its own initialization marker.
- Unexpected response bodies are not stringified, displayed, logged, persisted, or transmitted.
- `connect-src 'none'`; no analytics, third-party dependencies, forms, frames, images, or service worker.

## Important injection prerequisite

Static review shows this build injects the window messaging proxy during a gated Island extension start/reload sweep over already loaded eligible tabs. The controlling flag defaults to disabled, and tenant/domain/script policy can also exclude the page. Website code cannot enable that flag or force the extension to inject.

Therefore `SILENT_INDETERMINATE` can be a correct result even with valid PoC code. For an authorized lab test, keep the `/poc/` tab loaded while performing your normal approved Island extension restart/reload procedure, then run the one-shot canary. Do not change tenant flags or production policy solely to force a positive result.

Ordinary extension-level logging or telemetry cannot be excluded from static review. Use an isolated test tenant/profile and synthetic or empty vault if zero production impact is required.

## Responsible disclosure

GitHub Pages sites are normally public. Publishing even this safe validation artifact may reveal an unresolved product issue. Prefer a private/internal test host or coordinate disclosure with Island before making the repository public. Do not modify this repository to request sensitive methods or real user data.
