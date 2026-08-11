# Island Engine D1 safe opaque-origin validation site

This repository is a static, GitHub Pages-compatible validator for authorized Island Engine security testing. The canonical V4 build is:

```text
D1_SAFE_V4_20260810_A91F6D
```

The primary test is intentionally narrow. A child frame sandboxed with `allow-scripts` but **without** `allow-same-origin` sends exactly one hardcoded request to its parent:

```text
runtimeInfo.getIslandDomain()
```

The parent page must first observe that request from the exact child Window with `MessageEvent.origin === "null"`. A live confirmation is accepted only if the response then arrives from the top Window at the site origin, carries the same secure random session, uses a different UUID sender, has the exact expected envelope, follows exactly one observed request, has no error, and contains one of the fixed Island deployment domains. The domain is allowlist-checked in memory and immediately redacted and discarded.

The V4 page never calls a password manager, datastore, vault, secret, master-key, tab-content, screenshot, policy-write, or other sensitive or state-changing API.

## Repository layout

- `/index.html` — inert deployment control page with no JavaScript.
- `/DEPLOYMENT_CHECK_V4.txt` — plain-text V4 deployment fingerprint.
- `/d1-v4-20260810-a91f6d/index.html` — canonical V4 validation page.
- `/d1-v4-20260810-a91f6d/d1-safe-opaque-frame-poc.v4.a91f6d.js` — integrity-pinned parent validator.
- `/d1-v4-20260810-a91f6d/opaque-child.v4.a91f6d.html` — sandboxed child containing a CSP-hash-pinned one-shot emitter.
- `/robots.txt` and `/.nojekyll` — deployment controls.

The audit workspace may still contain V3 as a retired comparison artifact. The V4 release ZIP excludes it; do not copy or deploy V3 for a new run.

## Deploy to GitHub Pages

1. Upload the **contents** of this directory to the root of a new empty repository. Do not upload the workspace's `/pocs`, `/lab`, `/work`, or `/artifacts` directories.
2. In **Settings → Pages**, choose **Deploy from a branch**, then select `main` and `/(root)`.
3. After deployment finishes, open `/DEPLOYMENT_CHECK_V4.txt`. It must contain exactly `D1_SAFE_V4_20260810_A91F6D`.
4. Open `/d1-v4-20260810-a91f6d/?build=D1_SAFE_V4_20260810_A91F6D` in the authorized Island test profile.
5. Require the visible status `V4_READY_NO_RPC` and opaque-child state `READY_ORIGIN_NULL_VERIFIED` before doing anything else.
6. Static tracing shows the reviewed MV2 proxy is injected during a gated Engine start/reload sweep over already loaded eligible tabs. Therefore, leave the V4 tab loaded while performing the normal approved Island Engine restart/reload procedure, then click **Run one opaque-origin core RPC** once.

The page does not automatically retry. Reloading and clicking again is a separate test run and sends another request.

## Evidence interpretation

- `V4_LIVE_CONFIRMED` — evidence-grade positive result. The parent observed one exact RPC request from an opaque-origin child and then received the exact correlated, allowlisted core result from the top Window. The value was redacted and discarded.
- `V4_BRIDGE_INACTIVE_NO_INJECTION_EVIDENCE` — the opaque request was observed, but neither the reviewed MV2 injection marker nor a correlated response appeared. This is evidence that the bridge was inactive on this document. It does **not** prove the vulnerable code was fixed.
- `V4_INDETERMINATE_LIVE_MARKER_NO_RESPONSE` — the exact Engine marker appeared during this document, but the core call did not complete.
- `V4_INDETERMINATE_MARKER_PRESENT_NO_RESPONSE` — a marker exists but may be stale; no core response arrived.
- Any other `V4_INDETERMINATE_*` status — a prerequisite, sequence, source, origin, sender, envelope, or response check failed. Stop and do not claim confirmation.
- Any `*_NO_RPC` status — no Internal RPC request was emitted.

Only `V4_LIVE_CONFIRMED` confirms the live defect.

## Safety and anti-false-positive properties

- The module, method, empty parameter list, message type, response allowlist, timeouts, and request maximum are compile-time constants. URL parameters cannot change them.
- The opaque child is one-shot. The parent sends one non-RPC arm message, then must observe exactly one child RPC request. There is no retry, alternate method, fallback, or batch.
- The child request must have `origin === "null"`, `source === iframe.contentWindow`, a trusted browser-generated MessageEvent, exact own keys, and the parent's secure session and sender.
- The response must have `origin === location.origin`, `source === window`, a trusted browser-generated MessageEvent, the same session, a distinct UUIDv4 sender, exact own keys, `error == null`, and an exact allowlisted domain.
- Unexpected response values and errors are never displayed, stringified, logged, persisted, copied, downloaded, or transmitted.
- The parent only performs read-only checks of the proxy's single known MV2 initialization key, `__0JXqa4ByyQo8jvW4__`. The site never enumerates storage and contains no storage write API.
- Both executable surfaces are content-pinned: the parent script uses Subresource Integrity and the child's only inline script uses a CSP SHA-384 source.
- CSP disables runtime connections, images, media, objects, workers, manifests, forms, and unapproved frames. The code contains no `fetch`, XHR, WebSocket, beacon, service worker, analytics, or third-party dependency.

Loading the document, its same-origin JavaScript, and its same-origin child HTML necessarily uses normal static hosting requests. After those files load, the validator makes no application network request.

## Important limitations

The website cannot enable `extension-inject-window-messaging-hub-on-reload-enabled`, override tenant policy, reload the Engine, or force injection. If the flag or another eligibility gate is disabled, `V4_BRIDGE_INACTIVE_NO_INJECTION_EVIDENCE` is the correct outcome.

No page-only test can cryptographically prove which extension authored a `window.postMessage` response because the protocol itself has no authentication. The fresh path, pinned code, CSP, exact opaque source, strict sequence, independent sender, and clean test profile substantially reduce false positives. For disclosure-quality evidence, capture the V4 result together with Island extension activity logging or another privileged observation showing the signed Engine handled the same test tab.

GitHub Pages repositories and sites are normally public. Coordinate responsible disclosure with Island or use an approved private/internal static host before publishing an unresolved issue.
