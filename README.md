# Island Engine D1 safe validation site

This is a static, GitHub Pages-compatible validation site for authorized testing of Island Engine build `150.1.96.29`. The canonical probe is `D1_SAFE_V3_20260810_5E7A2C`.

`TIMEOUT_INCONCLUSIVE` and the sentence "No matching response arrived within 5 seconds" belong to a retired legacy PoC and do not exist in V3. Seeing either one proves the browser is loading the wrong deployment or stale files.

It is deliberately **not** a credential-extraction exploit. The PoC hardcodes one read-only, always-registered Internal RPC canary:

```text
runtimeInfo.getIslandDomain()
```

The method returns Island's low-sensitivity deployment domain from memory. The site accepts only one of the fixed domains present in this build, immediately discards the value, and never displays, logs, stores, or transmits it. The site cannot select another RPC module or method and does not request a datastore, secret identifier, secret value, password, payment field, private key, or master key.

## Repository layout

- `/index.html` — inert deployment control page with the V3 build ID and links.
- `/DEPLOYMENT_CHECK_V3.txt` — plain-text deployment fingerprint.
- `/d1-v3-20260810/index.html` — canonical, manually triggered V3 validation page.
- `/d1-v3-20260810/d1-safe-bridge-poc.v3.5e7a2c.js` — integrity-pinned, one-shot core canary.
- `/robots.txt` — asks search engines not to index this test site.
- `/.nojekyll` — serves the files without Jekyll processing.

All asset references are relative, so the site works at a GitHub project URL such as:

```text
https://USERNAME.github.io/REPOSITORY/
https://USERNAME.github.io/REPOSITORY/d1-v3-20260810/
```

## Deploy to GitHub Pages

1. Use a new empty repository, or delete/replace the old deployed files first. Do not upload the workspace's legacy `/pocs` folder.
2. Extract the supplied ZIP and upload the ZIP **contents** to the repository root. The repository root must contain `index.html`, `DEPLOYMENT_CHECK_V3.txt`, and the `d1-v3-20260810` directory.
3. Open **Settings -> Pages**.
4. Under **Build and deployment**, select **Deploy from a branch**.
5. Select the `main` branch and `/(root)`, then save. Wait until the Pages deployment finishes.
6. Open `/DEPLOYMENT_CHECK_V3.txt`. It must show exactly `D1_SAFE_V3_20260810_5E7A2C`.
7. Open `/d1-v3-20260810/?build=D1_SAFE_V3_20260810_5E7A2C` only in the authorized Island test browser/profile.
8. Before clicking, require both the visible build `D1_SAFE_V3_20260810_5E7A2C` and status `V3_JS_READY_NO_REQUEST_SENT`. Any `TIMEOUT_INCONCLUSIVE` page is the retired deployment.

## Interpretation

- `V3_PASS_CORE_INTERNAL_RPC`: the page completed a round trip to the always-registered Internal `runtimeInfo` getter. This dynamically confirms D1 routing without reading vault or policy data; the domain value is discarded.
- `V3_RPC_ERROR_INCONCLUSIVE`: the bridge returned an error; successful canary execution was not confirmed. Stop.
- `V3_SILENT_INDETERMINATE`: page messaging worked, but no matching bridge response arrived. This does not prove the bridge is absent. Stop.
- `V3_RPC_UNEXPECTED_DISCARDED`: an unexpected response shape was discarded without inspection. Stop.
- `V3_SELF_MESSAGE_FAILED_NO_RPC`: the page's own message check failed, so no Island RPC was sent.
- `V3_SCRIPT_NOT_LOADED_BUILD_5E7A2C` or `V3_BUILD_MISMATCH_NO_RPC`: deployment or cache integrity failed; no RPC can be sent.

## Safety properties

- No configurable module, method, parameters, destination, or data-exfiltration endpoint.
- No datastore, secret, master-key, tab-content, screenshot, or state-changing method.
- One Island RPC request only; no retry or automatic fallback. A separate page-only self-message cannot satisfy the Island proxy's request validator.
- Exact same-window, same-origin, session, sender, `error == null`, response type, and fixed-domain validation.
- The PoC does not read or write cookies, localStorage, sessionStorage, IndexedDB, or result persistence. The injected Island proxy may independently write its own initialization marker.
- Unexpected response bodies are not stringified, displayed, logged, persisted, or transmitted.
- The JavaScript asset is pinned by Subresource Integrity.
- `connect-src 'none'`; no analytics, third-party dependencies, forms, frames, images, or service worker.

## Important injection prerequisite

Static review shows this build injects the window messaging proxy during a gated Island extension start/reload sweep over already loaded eligible tabs. The controlling flag defaults to disabled, and tenant/domain/script policy can also exclude the page. Website code cannot enable that flag or force the extension to inject.

Therefore `V3_SILENT_INDETERMINATE` can be a correct result even with valid PoC code. For an authorized lab test, keep the V3 tab loaded while performing your normal approved Island extension restart/reload procedure, then run the one-shot canary. Do not change tenant flags or production policy solely to force a positive result.

Ordinary extension-level logging or telemetry cannot be excluded from static review. Use an isolated test tenant/profile and synthetic or empty vault if zero production impact is required.

## Responsible disclosure

GitHub Pages sites are normally public. Publishing even this safe validation artifact may reveal an unresolved product issue. Prefer a private/internal test host or coordinate disclosure with Island before making the repository public. Do not modify this repository to request sensitive methods or real user data.
