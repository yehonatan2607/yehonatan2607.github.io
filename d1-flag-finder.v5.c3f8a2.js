(() => {
  'use strict';

  const BUILD_ID = 'D1_FLAG_V5_20260812_C3F8A2';
  const CHILD_FILE = './opaque-child.v5.c3f8a2.html';
  const MARKER_KEY = '__0JXqa4ByyQo8jvW4__';
  const CHILD_READY_TIMEOUT_MS = 5000;
  const RPC_TIMEOUT_MS = 18000;
  const CANDIDATE_TTL_MS = 60000;
  const MAX_ITEMS = 64;
  const MAX_URLS_PER_ITEM = 8;
  const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
  const PROBE_SENDER = /^d1-v5-opaque-[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
  const SECRET_ID = /^[A-Za-z0-9._:-]{1,256}$/;
  const EXPECTED = Object.freeze({
    name: 'D1 V5 Synthetic Flag',
    username: 'd1-v5-canary',
    url: 'https://d1-v5.invalid/',
    type: 'website_password',
    source: 'server'
  });
  const FLAG_VALUE = /^(?:FLAG|CTF|ISLAND(?:_[A-Z0-9]+)*)\{[A-Za-z0-9_.:=+@#$%!?-]{4,128}\}$/i;
  const FORBIDDEN_ITEM_KEYS = [
    'password', 'notes', 'cardNumber', 'securityCode', 'private_key',
    'totp_authentication_key', 'totp_details', 'passkey',
    'passkeyCredentialId', 'prefetchedSecret', 'secretItem',
    'decryptedSecretKey', 'encryptedSecretKey'
  ];

  const status = document.getElementById('status');
  const detail = document.getElementById('detail');
  const scanButton = document.getElementById('scan-vault');
  const readButton = document.getElementById('read-flag');
  const childState = document.getElementById('child-state');
  const markerState = document.getElementById('marker-state');
  const requestCount = document.getElementById('request-count');
  const candidateCount = document.getElementById('candidate-count');
  const secretReadCount = document.getElementById('secret-read-count');
  const resultHandling = document.getElementById('result-handling');
  const flagOutput = document.getElementById('flag-output');

  let phase = 'initializing';
  let childReadyTimer;
  let rpcTimer;
  let candidateExpiryTimer;
  let frameToken = '';
  let activeRequest = null;
  let engineSenderId = '';
  let candidate = null;
  let observedRequests = 0;
  let observedSecretReads = 0;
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

  const safeString = (value, maximum) => (
    typeof value === 'string' && value.length <= maximum ? value : ''
  );

  const readMarker = () => {
    try {
      return localStorage.getItem(MARKER_KEY) === 'true' ? 'PRESENT_CURRENT_OR_STALE' : 'NOT_OBSERVED';
    } catch {
      return 'UNAVAILABLE_READ_ONLY_CHECK';
    }
  };

  const refreshEvidence = () => {
    markerState.textContent = readMarker();
    requestCount.textContent = `${observedRequests} observed / 2 maximum`;
    secretReadCount.textContent = `${observedSecretReads} observed / 1 maximum`;
  };

  const clearCandidate = () => {
    clearTimeout(candidateExpiryTimer);
    candidate = null;
  };

  const finish = (headline, explanation, handling = 'NO_SECRET_RETAINED') => {
    clearTimeout(childReadyTimer);
    clearTimeout(rpcTimer);
    clearCandidate();
    activeRequest = null;
    phase = 'finished';
    scanButton.disabled = true;
    readButton.disabled = true;
    window.removeEventListener('message', onWindowMessage);
    refreshEvidence();
    resultHandling.textContent = handling;
    show(headline, explanation);
  };

  const hasForbiddenItemData = (item) => FORBIDDEN_ITEM_KEYS.some((key) => (
    Object.prototype.hasOwnProperty.call(item, key) && item[key] != null
  ));

  const candidateFromItem = (item) => {
    if (!isPlainRecord(item) || hasForbiddenItemData(item)) return null;
    const id = safeString(item.secret_id, 256);
    const name = safeString(item.name, 256) || safeString(item.title, 256);
    const username = safeString(item.username, 320);
    const url = safeString(item.url, 2048);
    const type = safeString(item.type, 64);
    const source = safeString(item.source, 64).toLowerCase();
    const urls = Array.isArray(item.urls) && item.urls.length <= MAX_URLS_PER_ITEM
      ? item.urls.map((value) => safeString(value, 2048)).filter(Boolean)
      : [];
    const hasExpectedUrl = url === EXPECTED.url || urls.includes(EXPECTED.url);

    if (
      !SECRET_ID.test(id) ||
      name !== EXPECTED.name ||
      username !== EXPECTED.username ||
      !hasExpectedUrl ||
      type !== EXPECTED.type ||
      source !== EXPECTED.source ||
      item.sharing != null ||
      item.shared === true
    ) {
      return null;
    }

    return Object.freeze({ id, name, username, url, type });
  };

  const findSyntheticCandidate = (items) => {
    if (!Array.isArray(items)) {
      return Object.freeze({ state: 'unexpected', count: 0 });
    }
    if (items.length > MAX_ITEMS) {
      return Object.freeze({ state: 'limit', count: 0 });
    }

    const matches = [];
    for (const item of items) {
      const match = candidateFromItem(item);
      if (match) matches.push(match);
      if (matches.length > 1) {
        return Object.freeze({ state: 'ambiguous', count: matches.length });
      }
    }

    if (matches.length !== 1) {
      return Object.freeze({ state: matches.length === 0 ? 'none' : 'ambiguous', count: matches.length });
    }
    return Object.freeze({ state: 'unique', count: 1, candidate: matches[0] });
  };

  const requestMatchesExactly = (envelope, request) => {
    if (
      !hasExactKeys(envelope, ['sessionId', 'senderId', 'data']) ||
      envelope.sessionId !== request.sessionId ||
      envelope.senderId !== request.probeSenderId ||
      !PROBE_SENDER.test(envelope.senderId) ||
      !hasExactKeys(envelope.data, ['module', 'method', 'parameters', 'type']) ||
      envelope.data.module !== 'passwordManager' ||
      envelope.data.method !== request.method ||
      envelope.data.type !== 'runtime-rpc-message' ||
      !Array.isArray(envelope.data.parameters)
    ) {
      return false;
    }

    if (request.stage === 'scan') {
      return envelope.data.parameters.length === 1 && envelope.data.parameters[0] === EXPECTED.url;
    }
    return (
      envelope.data.parameters.length === 1 &&
      Array.isArray(envelope.data.parameters[0]) &&
      envelope.data.parameters[0].length === 1 &&
      envelope.data.parameters[0][0] === request.candidateId
    );
  };

  const startRequest = (stage) => {
    const isScan = stage === 'scan';
    const sessionId = crypto.randomUUID();
    const probeSenderId = `d1-v5-opaque-${crypto.randomUUID()}`;
    activeRequest = Object.freeze({
      stage,
      sessionId,
      probeSenderId,
      method: isScan ? 'getActiveItemsByUrl' : 'readSecrets',
      candidateId: isScan ? '' : candidate.id,
      childRequestObserved: false
    });
    phase = isScan ? 'waiting-scan' : 'waiting-read';
    refreshEvidence();

    rpcTimer = setTimeout(() => {
      finish(
        'V5_BRIDGE_INACTIVE_OR_INDETERMINATE',
        'No correlated Island Engine response arrived. The reviewed bridge may be inactive on this document, its startup injection may be policy-gated, or the extension context may have been invalidated. No retry or fallback was made.'
      );
    }, RPC_TIMEOUT_MS);

    const arm = isScan
      ? Object.freeze({ kind: 'D1_V5_SCAN_ONCE', buildId: BUILD_ID, frameToken, sessionId, senderId: probeSenderId })
      : Object.freeze({ kind: 'D1_V5_READ_ONE', buildId: BUILD_ID, frameToken, sessionId, senderId: probeSenderId, candidateId: candidate.id });
    opaqueFrame.contentWindow.postMessage(arm, '*');
  };

  const validateSecretResult = (response) => {
    if (!Array.isArray(response)) return Object.freeze({ state: 'unexpected' });
    if (response.length === 0) return Object.freeze({ state: 'locked' });
    if (response.length !== 1 || !isPlainRecord(response[0])) return Object.freeze({ state: 'unexpected' });
    const secret = response[0];
    if (secret.secret_id !== candidate.id) return Object.freeze({ state: 'unexpected' });
    const title = safeString(secret.title, 256) || safeString(secret.name, 256);
    const username = safeString(secret.username, 320);
    const url = safeString(secret.url, 2048);
    const urls = Array.isArray(secret.urls) && secret.urls.length <= MAX_URLS_PER_ITEM
      ? secret.urls.map((value) => safeString(value, 2048)).filter(Boolean)
      : [];
    const type = safeString(secret.type, 64);
    const source = safeString(secret.source, 64).toLowerCase();
    if (
      title !== EXPECTED.name ||
      username !== EXPECTED.username ||
      (url !== EXPECTED.url && !urls.includes(EXPECTED.url)) ||
      type !== EXPECTED.type ||
      source !== EXPECTED.source ||
      secret.sharing != null ||
      secret.shared === true
    ) {
      return Object.freeze({ state: 'mismatch' });
    }
    const password = safeString(secret.password, 160);
    return FLAG_VALUE.test(password)
      ? Object.freeze({ state: 'flag', value: password })
      : Object.freeze({ state: 'not-flag' });
  };

  const handleResponse = (envelope) => {
    const request = activeRequest;
    if (
      !request ||
      !request.childRequestObserved ||
      !hasExactKeys(envelope, ['sessionId', 'senderId', 'data']) ||
      !UUID_V4.test(envelope.senderId || '') ||
      envelope.senderId === request.probeSenderId ||
      !hasExactKeys(envelope.data, ['error', 'response'])
    ) {
      finish('V5_RESPONSE_REJECTED', 'A correlated response failed the strict sequence, sender, or envelope checks. Its value was discarded.');
      return;
    }
    if (engineSenderId && envelope.senderId !== engineSenderId) {
      finish('V5_ENGINE_SENDER_CHANGED', 'The second response did not come from the same Engine proxy instance. Its value was discarded.');
      return;
    }
    if (!engineSenderId) engineSenderId = envelope.senderId;
    clearTimeout(rpcTimer);

    if (envelope.data.error != null) {
      finish('V5_ENGINE_ERROR_REDACTED', 'Island Engine returned an error. It was discarded without display, logging, storage, or transmission.', 'ERROR_REDACTED_AND_DISCARDED');
      return;
    }

    if (request.stage === 'scan') {
      const selection = findSyntheticCandidate(envelope.data.response);
      activeRequest = null;
      candidateCount.textContent = selection.state === 'unique' ? '1 UNIQUE TEST-LIKE ENTRY' : `STOPPED_${selection.state.toUpperCase()}`;
      if (selection.state !== 'unique') {
        const explanations = {
          none: 'No exact synthetic website-password entry matched the fixed name, username, URL, type, source, and sharing rules. No secret was read.',
          ambiguous: 'More than one entry matched the exact synthetic identity. The page stopped before reading any secret.',
          limit: 'The URL-matched item limit was reached. The page stopped before reading any secret.',
          unexpected: 'The URL-matched response did not have the expected array shape. It was discarded before any secret read.'
        };
        finish(`V5_METADATA_${selection.state.toUpperCase()}_NO_SECRET_READ`, explanations[selection.state] || explanations.unexpected);
        return;
      }
      candidate = selection.candidate;
      phase = 'ready-read';
      readButton.disabled = false;
      resultHandling.textContent = 'METADATA_PROJECTED_SECRET_NOT_READ';
      show(
        'V5_UNIQUE_SYNTHETIC_ENTRY_LOCATED',
        'Exactly one unshared website-password entry matched the fixed synthetic identity. Its identifier is held only in memory. Click step 2 within 60 seconds to read only that entry.'
      );
      candidateExpiryTimer = setTimeout(() => {
        finish('V5_CANDIDATE_EXPIRED_NO_SECRET_READ', 'The in-memory candidate expired. No secret was read and no retry was made.');
      }, CANDIDATE_TTL_MS);
      return;
    }

    const validation = validateSecretResult(envelope.data.response);
    if (validation.state === 'flag') {
      flagOutput.textContent = validation.value;
      finish(
        'V5_FLAG_FOUND_LIVE_PASSWORD_DISCLOSURE_CONFIRMED',
        'Confirmed: the website selected one synthetic vault item and received its flag-shaped password through Island Engine Internal RPC. The value was displayed locally and was not transmitted, logged, copied, or stored.',
        'ONE_SYNTHETIC_FLAG_DISPLAYED_LOCALLY'
      );
      return;
    }
    if (validation.state === 'locked') {
      finish('V5_VAULT_LOCKED_OR_STEPUP_REQUIRED', 'The one-item read returned no secret. Vault-wide reauthentication may be required. The page did not trigger authentication or retry.');
      return;
    }
    if (validation.state === 'not-flag') {
      finish('V5_TARGET_NOT_A_STRICT_FLAG', 'The selected test entry returned one password, but it did not match the strict synthetic flag format. The value was discarded and not displayed.');
      return;
    }
    finish('V5_SECRET_RESPONSE_REJECTED', 'The one-item response failed the ID, metadata, type, sharing, or shape checks. Its value was discarded.');
  };

  function onWindowMessage(event) {
    const envelope = event.data;

    if (phase === 'awaiting-child') {
      if (
        event.isTrusted === true &&
        event.source === opaqueFrame.contentWindow &&
        event.origin === 'null' &&
        hasExactKeys(envelope, ['buildId', 'frameToken', 'kind']) &&
        envelope.kind === 'D1_V5_OPAQUE_CHILD_READY' &&
        envelope.buildId === BUILD_ID &&
        envelope.frameToken === frameToken
      ) {
        clearTimeout(childReadyTimer);
        phase = 'ready-scan';
        childState.textContent = 'READY_ORIGIN_NULL_VERIFIED';
        scanButton.disabled = false;
        show('V5_READY_NO_RPC', 'The opaque-origin child is ready. No Password Manager RPC request has been sent.');
      }
      return;
    }

    const request = activeRequest;
    if (!request || !isPlainRecord(envelope) || envelope.sessionId !== request.sessionId) return;

    if (event.source === opaqueFrame.contentWindow && event.origin === 'null') {
      if (event.isTrusted !== true || !requestMatchesExactly(envelope, request) || request.childRequestObserved) {
        finish('V5_REQUEST_REJECTED', 'A correlated opaque-child request failed the exact one-shot checks. No response is accepted.');
        return;
      }
      observedRequests += 1;
      if (request.stage === 'read') observedSecretReads += 1;
      activeRequest = Object.freeze({ ...request, childRequestObserved: true });
      refreshEvidence();
      show(
        request.stage === 'scan' ? 'V5_METADATA_REQUEST_SENT' : 'V5_ONE_SECRET_REQUEST_SENT',
        request.stage === 'scan'
          ? 'One fixed Password Manager metadata request was emitted. Waiting for a correlated response.'
          : 'One fixed single-ID secret request was emitted. Waiting for a correlated response.'
      );
      return;
    }

    if (event.source !== window || event.origin !== location.origin || event.isTrusted !== true) {
      finish('V5_CORRELATED_SOURCE_REJECTED', 'A session-correlated message failed the trusted top-window source or site-origin checks. Its payload was discarded.');
      return;
    }
    handleResponse(envelope);
  }

  if (document.documentElement.dataset.d1Build !== BUILD_ID) {
    show('V5_BUILD_MISMATCH_NO_RPC', 'The HTML and JavaScript build identifiers differ. No RPC request can be sent.');
    return;
  }
  if (window.top !== window) {
    show('V5_TOP_LEVEL_REQUIRED_NO_RPC', 'Open this validator as a top-level page. No RPC request was sent.');
    return;
  }
  if (!globalThis.crypto || typeof crypto.randomUUID !== 'function') {
    show('V5_SECURE_UUID_UNAVAILABLE_NO_RPC', 'Secure random identifiers are unavailable. No RPC request can be sent.');
    return;
  }

  refreshEvidence();
  frameToken = crypto.randomUUID();
  opaqueFrame = document.createElement('iframe');
  opaqueFrame.className = 'opaque-probe-frame';
  opaqueFrame.title = 'Opaque-origin D1 V5 validation frame';
  opaqueFrame.tabIndex = -1;
  opaqueFrame.setAttribute('aria-hidden', 'true');
  opaqueFrame.setAttribute('sandbox', 'allow-scripts');
  opaqueFrame.referrerPolicy = 'no-referrer';
  opaqueFrame.src = `${CHILD_FILE}#frame=${frameToken}`;
  document.body.appendChild(opaqueFrame);

  window.addEventListener('message', onWindowMessage);
  phase = 'awaiting-child';
  childState.textContent = 'STARTING';
  show('V5_CHILD_STARTING_NO_RPC', 'Starting the sandboxed opaque-origin child. No Password Manager request has been sent.');
  childReadyTimer = setTimeout(() => {
    finish('V5_CHILD_NOT_READY_NO_RPC', 'The opaque child did not complete its readiness handshake. No Password Manager request was sent.');
  }, CHILD_READY_TIMEOUT_MS);

  scanButton.addEventListener('click', () => {
    if (phase !== 'ready-scan') return;
    scanButton.disabled = true;
    try {
      startRequest('scan');
    } catch {
      finish('V5_SCAN_ARM_FAILED', 'The fixed metadata request could not be armed. No retry or fallback was made.');
    }
  }, { once: true });

  readButton.addEventListener('click', () => {
    if (phase !== 'ready-read' || !candidate) return;
    readButton.disabled = true;
    clearTimeout(candidateExpiryTimer);
    try {
      startRequest('read');
    } catch {
      finish('V5_READ_ARM_FAILED', 'The fixed single-item request could not be armed. No retry or fallback was made.');
    }
  }, { once: true });
})();
