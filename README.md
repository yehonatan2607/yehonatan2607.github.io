# Island Engine D1 synthetic flag finder V5

Build: `D1_FLAG_V5_20260812_C3F8A2`

This is a constrained, non-transmitting validation page for the Island Engine window-messaging issue. It is intentionally not a generic RPC console or password dumper.

## What it does

1. After the first explicit click, it makes one fixed `passwordManager.getActiveItemsByUrl("https://d1-v5.invalid/")` RPC.
2. It proceeds only if exactly one unshared, server-owned `website_password` item has the exact title `D1 V5 Synthetic Flag`, username `d1-v5-canary`, and URL `https://d1-v5.invalid/`.
3. After the second explicit click, it makes one fixed `passwordManager.readSecrets([id])` RPC for only that item.
4. It displays only a strict synthetic flag value beginning with `FLAG`, `CTF`, or `ISLAND` and enclosed in braces.

The page has `connect-src 'none'`, no network API, no analytics, no forms, no clipboard access, no storage writes, no console calls, no retry/fallback, and no master-key call. Engine's own injected proxy may write its historical localStorage marker.

## Expected test entry

Create an owned, unshared website-password entry with this exact synthetic identity:

- name/title: `D1 V5 Synthetic Flag`
- username: `d1-v5-canary`
- URL: `https://d1-v5.invalid/`
- password: `FLAG{YOUR_SYNTHETIC_VALUE}`

If the metadata differs or more than one entry matches, V5 intentionally stops before calling `readSecrets`.

The URL-matched RPC returns complete item objects rather than a guaranteed metadata-only DTO. V5 immediately rejects any candidate containing known secret-bearing fields, projects only the exact identity and `secret_id`, and never serializes or logs the raw response.

## Run order

The vulnerable proxy must already be injected in this exact document. In reviewed Engine builds that injection is controlled by an Island feature/policy gate and may be inactive.

1. Publish `index.html`, `d1-flag-finder.v5.c3f8a2.js`, and `opaque-child.v5.c3f8a2.html` together at one HTTPS path.
2. Open `index.html` as a top-level page and wait for `V5_READY_NO_RPC`.
3. If your approved lab procedure requires an Engine restart, keep this exact document open through that restart and do not navigate or reload it afterward.
4. Click **1. Locate one synthetic entry** once.
5. Only if the page reports `V5_UNIQUE_SYNTHETIC_ENTRY_LOCATED`, click **2. Read only that entry** once.

`V5_BRIDGE_INACTIVE_OR_INDETERMINATE` means the page received no correlated Engine response. It does not prove the shipped code is patched.

## Safety limits

- Use only in an authorized test profile.
- Do not change the script into a bulk secret reader.
- Do not remove the exact candidate, ID, response, or flag-format checks.
- Do not add networking, telemetry, clipboard, storage persistence, automatic retries, or configurable RPC methods.
- The page displays the synthetic flag locally if confirmed; the browser UI and Island extension may still produce ordinary local logs or telemetry outside this page's control.
