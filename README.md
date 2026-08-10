# Island Engine D1 safe validation site

This is a static, GitHub Pages-compatible validation site for authorized testing of Island Engine build `150.1.96.29`.

It is deliberately **not** a credential-extraction exploit. The PoC hardcodes one read-only Internal RPC canary:

```text
passwordManager.isReauthEnabledForAction("")
```

The empty-action path deterministically returns `false`. The site cannot select another RPC module or method and does not request a datastore, secret identifier, secret value, password, payment field, private key, or master key.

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
6. Open the published `/poc/` URL only in the authorized Island test browser/profile.

## Interpretation

- `PASS_EXACT_FALSE`: the page completed a round trip to Internal `passwordManager` and received the exact deterministic `false` result. This dynamically confirms D1 routing without reading vault data.
- `ERROR_INCONCLUSIVE`: the bridge returned an error; successful canary execution was not confirmed. Stop.
- `TIMEOUT_INCONCLUSIVE`: no matching response arrived. This does not prove the bridge is absent. Stop.
- `UNEXPECTED_DISCARDED`: an unexpected response shape was discarded without inspection. Stop.

## Safety properties

- No configurable module, method, parameters, destination, or data-exfiltration endpoint.
- No datastore, secret, master-key, tab-content, screenshot, or state-changing method.
- One request only; no retry or automatic fallback.
- Exact same-window, same-origin, session, sender, `error == null`, and `response === false` validation.
- No cookies, localStorage, sessionStorage, IndexedDB, result persistence, or service worker.
- Unexpected response bodies are not stringified, displayed, logged, persisted, or transmitted.
- `connect-src 'none'`; no analytics, third-party dependencies, forms, frames, images, or service worker.

Ordinary extension-level logging or telemetry cannot be excluded from static review. Use an isolated test tenant/profile and synthetic or empty vault if zero production impact is required.

## Responsible disclosure

GitHub Pages sites are normally public. Publishing even this safe validation artifact may reveal an unresolved product issue. Prefer a private/internal test host or coordinate disclosure with Island before making the repository public. Do not modify this repository to request sensitive methods or real user data.
