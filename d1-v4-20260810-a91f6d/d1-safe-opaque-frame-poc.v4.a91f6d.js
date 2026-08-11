(() => {
  'use strict';

  const BUILD_ID = 'D1_SAFE_V4_20260810_A91F6D';
  const CHILD_FILE = './opaque-child.v4.a91f6d.html';
  const MARKER_KEY = '__0JXqa4ByyQo8jvW4__';
  const CHILD_READY_TIMEOUT_MS = 5000;
  const RPC_TIMEOUT_MS = 18000;
  const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
  const PROBE_SENDER = /^d1-v4-opaque-[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
  const SAFE_DOMAINS = new Set([
    'island.io',
    'island-browser.cn',
    'us-gov.island.io',
    'us-frh.island.io',
    'island.mil',
    'us-gov-dev.island.io'
  ]);

  const status = document.getElementById('status');
  const detail = document.getElementById('detail');
  const runButton = document.getElementById('run-canary');
  const childState = document.getElementById('child-state');
  const markerState = document.getElementById('marker-state');
  const requestCount = document.getElementById('request-count');
  const responseCount = document.getElementById('response-count');
  const resultHandling = document.getElementById('result-handling');

  let phase = 'initializing';
  let fired = false;
  let finished = false;
  let childReadyTimer;
  let rpcTimer;
  let sessionId = '';
  let probeSenderId = '';
  let frameToken = '';
  let observedChildRequests = 0;
  let correlatedTopResponses = 0;
  let armMessagesSent = 0;
  let opaqueFrame;

  const show = (headline, explanation) => {
    status.textContent = headline;
    detail.textContent = explanation;
  };

  const isPlainRecord = (value) => (
    value !== null &&
    typeof value === 'object' &&
    !Array.isArray(value) &&
    Object.getPrototypeOf(value) === Object.prototype
  );

  const hasExactKeys = (value, expected) => {
    if (!isPlainRecord(value)) return false;
    const actual = Object.keys(value).sort();
    const wanted = [...expected].sort();
    return actual.length === wanted.length && actual.every((key, index) => key === wanted[index]);
  };

  const readExactMarker = () => {
    try {
      return Object.freeze({ accessible: true, present: localStorage.getItem(MARKER_KEY) === 'true' });
    } catch {
      return Object.freeze({ accessible: false, present: false });
    }
  };

  const markerAtLoad = readExactMarker();

  const describeMarker = (current) => {
    if (!markerAtLoad.accessible || !current.accessible) {
      return 'UNAVAILABLE_READ_ONLY_CHECK';
    }
    if (!markerAtLoad.present && current.present) {
      return 'APPEARED_DURING_THIS_DOCUMENT';
    }
    if (markerAtLoad.present) {
      return 'PRESENT_AT_LOAD_CURRENT_OR_STALE';
    }
    return 'NOT_OBSERVED';
  };

  const refreshMarker = () => {
    const current = readExactMarker();
    markerState.textContent = describeMarker(current);
    return current;
  };

  const refreshCounts = () => {
    requestCount.textContent = `${observedChildRequests} observed / 1 maximum`;
    responseCount.textContent = `${correlatedTopResponses} correlated`;
  };

  const finish = (headline, explanation, handling = 'NO_VALUE_RETAINED') => {
    if (finished) return;
    finished = true;
    phase = 'finished';
    clearTimeout(childReadyTimer);
    clearTimeout(rpcTimer);
    window.removeEventListener('message', onWindowMessage);
    refreshMarker();
    refreshCounts();
    resultHandling.textContent = handling;
    show(headline, explanation);
  };

  const requestMatchesExactly = (envelope) => (
    hasExactKeys(envelope, ['sessionId', 'senderId', 'data']) &&
    envelope.sessionId === sessionId &&
    envelope.senderId === probeSenderId &&
    PROBE_SENDER.test(envelope.senderId) &&
    hasExactKeys(envelope.data, ['module', 'method', 'parameters', 'type']) &&
    envelope.data.module === 'runtimeInfo' &&
    envelope.data.method === 'getIslandDomain' &&
    Array.isArray(envelope.data.parameters) &&
    envelope.data.parameters.length === 0 &&
    envelope.data.type === 'runtime-rpc-message'
  );

  function onWindowMessage(event) {
    const envelope = event.data;

    if (phase === 'awaiting-child') {
      if (
        event.isTrusted === true &&
        event.source === opaqueFrame.contentWindow &&
        event.origin === 'null' &&
        hasExactKeys(envelope, ['buildId', 'frameToken', 'kind']) &&
        envelope.kind === 'D1_V4_OPAQUE_CHILD_READY' &&
        envelope.buildId === BUILD_ID &&
        envelope.frameToken === frameToken
      ) {
        clearTimeout(childReadyTimer);
        phase = 'ready';
        childState.textContent = 'READY_ORIGIN_NULL_VERIFIED';
        runButton.disabled = false;
        show(
          'V4_READY_NO_RPC',
          `${BUILD_ID} loaded. The sandboxed child has an opaque origin. No Internal RPC request has been sent.`
        );
      }
      return;
    }

    if (phase !== 'armed' && phase !== 'waiting-response') return;
    if (!isPlainRecord(envelope) || envelope.sessionId !== sessionId) return;

    if (event.source === opaqueFrame.contentWindow && event.origin === 'null') {
      if (event.isTrusted !== true || !requestMatchesExactly(envelope)) {
        finish(
          'V4_INDETERMINATE_OPAQUE_REQUEST_REJECTED',
          'A session-correlated child message failed the trusted-event or exact-request checks. Stop; no result is accepted.'
        );
        return;
      }

      observedChildRequests += 1;
      refreshCounts();
      if (observedChildRequests !== 1 || armMessagesSent !== 1) {
        finish(
          'V4_INDETERMINATE_REQUEST_COUNT_VIOLATION',
          'The exact one-request invariant was not satisfied. Stop; no response can be accepted.'
        );
        return;
      }

      phase = 'waiting-response';
      show(
        'V4_OPAQUE_REQUEST_OBSERVED_WAITING',
        'Exactly one safe RPC request was observed from the sandboxed child with MessageEvent origin null. Waiting for a correlated top-window response.'
      );
      return;
    }

    if (event.source !== window || event.origin !== location.origin || event.isTrusted !== true) {
      finish(
        'V4_INDETERMINATE_CORRELATED_SOURCE_REJECTED',
        'A session-correlated message failed the trusted top-window source or site-origin checks. Its payload was not accepted.'
      );
      return;
    }

    correlatedTopResponses += 1;
    refreshCounts();
    if (phase !== 'waiting-response' || observedChildRequests !== 1 || correlatedTopResponses !== 1) {
      finish(
        'V4_INDETERMINATE_RESPONSE_SEQUENCE',
        'The response did not follow the required one-request, one-response sequence. Stop; no result is accepted.'
      );
      return;
    }

    if (
      !hasExactKeys(envelope, ['sessionId', 'senderId', 'data']) ||
      envelope.senderId === probeSenderId ||
      !UUID_V4.test(envelope.senderId) ||
      !hasExactKeys(envelope.data, ['error', 'response'])
    ) {
      finish(
        'V4_INDETERMINATE_RESPONSE_SHAPE',
        'The correlated response failed the independent-sender or exact-envelope checks. Its value was discarded.'
      );
      return;
    }

    if (envelope.data.error != null) {
      finish(
        'V4_INDETERMINATE_BRIDGE_ERROR_RESPONSE',
        'A correlated response carried an error. The error was intentionally not displayed, serialized, logged, stored, or transmitted.',
        'ERROR_REDACTED_AND_DISCARDED'
      );
      return;
    }

    if (typeof envelope.data.response === 'string' && SAFE_DOMAINS.has(envelope.data.response)) {
      finish(
        'V4_LIVE_CONFIRMED',
        'Confirmed: Island Engine accepted one Internal RPC request from an opaque-origin child frame and returned the allowlisted runtime domain to this website. The returned value was immediately redacted and discarded.',
        'ALLOWLIST_MATCH_REDACTED_AND_DISCARDED'
      );
      return;
    }

    finish(
      'V4_INDETERMINATE_UNEXPECTED_RESPONSE',
      'The correlated response value was not an expected allowlisted domain. It was discarded without display, serialization, logging, storage, or transmission.',
      'UNEXPECTED_VALUE_DISCARDED'
    );
  }

  if (document.documentElement.dataset.d1Build !== BUILD_ID) {
    show('V4_BUILD_MISMATCH_NO_RPC', 'The HTML and JavaScript build identifiers differ. No RPC request can be sent.');
    return;
  }

  if (window.top !== window) {
    show('V4_TOP_LEVEL_REQUIRED_NO_RPC', 'The validator itself is framed. Open it as a top-level page. No RPC request was sent.');
    return;
  }

  if (!globalThis.crypto || typeof crypto.randomUUID !== 'function') {
    show('V4_SECURE_UUID_UNAVAILABLE_NO_RPC', 'Secure random identifiers are unavailable. No RPC request can be sent.');
    return;
  }

  refreshMarker();
  refreshCounts();
  frameToken = crypto.randomUUID();
  opaqueFrame = document.createElement('iframe');
  opaqueFrame.className = 'opaque-probe-frame';
  opaqueFrame.title = 'Opaque-origin D1 validation frame';
  opaqueFrame.tabIndex = -1;
  opaqueFrame.setAttribute('aria-hidden', 'true');
  opaqueFrame.setAttribute('sandbox', 'allow-scripts');
  opaqueFrame.referrerPolicy = 'no-referrer';
  opaqueFrame.src = `${CHILD_FILE}#frame=${frameToken}`;
  document.body.appendChild(opaqueFrame);

  window.addEventListener('message', onWindowMessage);
  phase = 'awaiting-child';
  childState.textContent = 'STARTING';
  show('V4_CHILD_STARTING_NO_RPC', 'Starting the sandboxed opaque-origin child. No Internal RPC request has been sent.');
  childReadyTimer = setTimeout(() => {
    finish(
      'V4_CHILD_NOT_READY_NO_RPC',
      'The opaque-origin child did not complete its readiness handshake. No Internal RPC request was sent.'
    );
  }, CHILD_READY_TIMEOUT_MS);

  runButton.addEventListener('click', () => {
    if (fired || phase !== 'ready') return;
    fired = true;
    runButton.disabled = true;
    sessionId = crypto.randomUUID();
    probeSenderId = `d1-v4-opaque-${crypto.randomUUID()}`;
    phase = 'armed';
    armMessagesSent = 1;
    refreshMarker();
    show(
      'V4_ARMED_WAITING_FOR_OPAQUE_REQUEST',
      'The one-shot opaque child was armed. Waiting to observe its single hardcoded safe RPC request.'
    );

    rpcTimer = setTimeout(() => {
      const markerNow = refreshMarker();
      if (observedChildRequests !== 1) {
        finish(
          'V4_INDETERMINATE_CHILD_REQUEST_NOT_OBSERVED',
          'The parent did not observe the exact opaque-origin request. No response is accepted and no automatic retry was made.'
        );
      } else if (!markerAtLoad.accessible || !markerNow.accessible) {
        finish(
          'V4_INDETERMINATE_STORAGE_UNAVAILABLE_NO_RESPONSE',
          'The exact request was observed, but the passive marker could not be read and no correlated response arrived. No retry was made.'
        );
      } else if (!markerAtLoad.present && markerNow.present) {
        finish(
          'V4_INDETERMINATE_LIVE_MARKER_NO_RESPONSE',
          'The Engine injection marker appeared during this document, but no correlated core RPC response arrived. No retry was made.'
        );
      } else if (markerAtLoad.present || markerNow.present) {
        finish(
          'V4_INDETERMINATE_MARKER_PRESENT_NO_RESPONSE',
          'An Engine injection marker was present, but it may be stale and no correlated core RPC response arrived. No retry was made.'
        );
      } else {
        finish(
          'V4_BRIDGE_INACTIVE_NO_INJECTION_EVIDENCE',
          'The exact opaque-origin request was observed, but neither the reviewed MV2 injection marker nor a correlated response was seen. This is evidence that the bridge was inactive on this document; it does not prove the shipped code is patched. No retry was made.'
        );
      }
    }, RPC_TIMEOUT_MS);

    try {
      opaqueFrame.contentWindow.postMessage(Object.freeze({
        kind: 'D1_V4_ARM_ONCE',
        buildId: BUILD_ID,
        frameToken,
        sessionId,
        senderId: probeSenderId
      }), '*');
    } catch {
      finish(
        'V4_INDETERMINATE_ARM_POST_FAILED',
        'The opaque child could not be armed. No automatic retry or fallback request was made.'
      );
    }
  }, { once: true });
})();
