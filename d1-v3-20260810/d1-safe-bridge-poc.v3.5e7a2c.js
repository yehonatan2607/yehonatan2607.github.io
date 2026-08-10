(() => {
  'use strict';

  const BUILD_ID = 'D1_SAFE_V3_20260810_5E7A2C';
  const SELF_TEST_TIMEOUT_MS = 2000;
  const INJECTION_GRACE_MS = 2000;
  const RPC_TIMEOUT_MS = 10000;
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
  let fired = false;

  const show = (headline, explanation) => {
    status.textContent = headline;
    detail.textContent = explanation;
  };

  if (document.documentElement.dataset.d1Build !== BUILD_ID) {
    show('V3_BUILD_MISMATCH_NO_RPC', 'The HTML and JavaScript build identifiers differ. No RPC request can be sent. Replace the complete deployment.');
    return;
  }

  show('V3_JS_READY_NO_REQUEST_SENT', `${BUILD_ID} loaded. The canary has not run.`);
  runButton.disabled = false;

  runButton.addEventListener('click', () => {
    if (fired) return;
    fired = true;
    runButton.disabled = true;

    let sessionId;
    let senderId;
    let selfTestId;
    try {
      sessionId = crypto.randomUUID();
      senderId = `d1-v3-safe-probe-${crypto.randomUUID()}`;
      selfTestId = `d1-v3-page-self-test-${crypto.randomUUID()}`;
    } catch {
      show('V3_UUID_UNAVAILABLE_NO_RPC', 'Secure random identifiers could not be created. No Island RPC request was sent.');
      return;
    }

    let phase = 'self-test';
    let requestEchoSeen = false;
    let finished = false;
    let selfTestTimeout;
    let injectionGraceTimeout;
    let rpcTimeout;

    const finish = (headline, explanation) => {
      if (finished) return;
      finished = true;
      clearTimeout(selfTestTimeout);
      clearTimeout(injectionGraceTimeout);
      clearTimeout(rpcTimeout);
      window.removeEventListener('message', onMessage);
      show(headline, explanation);
    };

    const onMessage = (event) => {
      if (phase === 'self-test') {
        if (event.source !== window || event.origin !== location.origin) return;
        const selfMessage = event.data;
        if (!selfMessage || selfMessage.d1V3PageSelfTest !== selfTestId) return;

        clearTimeout(selfTestTimeout);
        phase = 'injection-grace';
        show(
          'V3_PAGE_MESSAGING_OK_WAITING_FOR_ISLAND',
          `${BUILD_ID}: the page-only message loop passed. No RPC has been sent yet.`
        );

        injectionGraceTimeout = setTimeout(() => {
          if (finished || phase !== 'injection-grace') return;
          phase = 'rpc';
          show(
            'V3_RPC_SENT_ONCE_WAITING',
            'Page messaging passed. Waiting up to 10 seconds for the one safe core RPC response.'
          );

          rpcTimeout = setTimeout(() => {
            finish(
              'V3_SILENT_INDETERMINATE',
              `The page message loop worked${requestEchoSeen ? ' and the outgoing request echo was observed' : ''}, but no matching Island RPC response arrived. The Island proxy may be disabled, absent, late, or policy-excluded. No retry or fallback request was sent.`
            );
          }, RPC_TIMEOUT_MS);

          const request = Object.freeze({
            sessionId,
            senderId,
            data: Object.freeze({
              module: 'runtimeInfo',
              method: 'getIslandDomain',
              parameters: Object.freeze([]),
              type: 'runtime-rpc-message'
            })
          });

          try {
            window.postMessage(request, location.origin);
          } catch {
            finish('V3_RPC_POST_FAILED', 'The one core RPC message could not be posted. No retry or fallback request was sent.');
          }
        }, INJECTION_GRACE_MS);
        return;
      }

      if (phase !== 'rpc') return;
      const envelope = event.data;
      if (!envelope || envelope.sessionId !== sessionId) return;

      if (event.source !== window || event.origin !== location.origin) {
        finish(
          'V3_SESSION_MATCH_REJECTED_SOURCE_ORIGIN',
          'A session-correlated message failed the same-window or same-origin check. Its payload was not inspected. Stop testing.'
        );
        return;
      }

      if (envelope.senderId === senderId) {
        requestEchoSeen = true;
        show(
          'V3_REQUEST_ECHO_SEEN_WAITING_FOR_ISLAND',
          'The browser delivered the outgoing request to this page. This does not prove Island received it; waiting for a response from an independent sender.'
        );
        return;
      }

      if (typeof envelope.senderId !== 'string' || !envelope.senderId) return;

      const rpcResult = envelope.data;
      if (!rpcResult || typeof rpcResult !== 'object') return;
      const hasResponse = Object.prototype.hasOwnProperty.call(rpcResult, 'response');
      const hasError = Object.prototype.hasOwnProperty.call(rpcResult, 'error');
      if (!hasResponse && !hasError) return;

      if (rpcResult.error != null) {
        finish(
          'V3_RPC_ERROR_INCONCLUSIVE',
          'The bridge replied, but successful core method execution was not confirmed. The error text was intentionally not displayed or retained. Stop after this one request.'
        );
      } else if (typeof rpcResult.response === 'string' && SAFE_DOMAINS.has(rpcResult.response)) {
        finish(
          'V3_PASS_CORE_INTERNAL_RPC',
          'Confirmed: this page reached the always-registered Internal runtimeInfo getter. The returned domain was allowlist-validated and discarded without display, logging, storage, or transmission.'
        );
      } else {
        finish(
          'V3_RPC_UNEXPECTED_DISCARDED',
          'An unexpected response was neither inspected, serialized, displayed, nor transmitted. Stop testing and review the browser state.'
        );
      }
    };

    window.addEventListener('message', onMessage);
    show(
      'V3_PAGE_SELF_TEST_RUNNING',
      `Running the ${BUILD_ID} page-only message check. No Island RPC has been sent.`
    );
    selfTestTimeout = setTimeout(() => {
      finish(
        'V3_SELF_MESSAGE_FAILED_NO_RPC',
        'This page did not receive its own same-window, same-origin test message. No Island RPC request was sent.'
      );
    }, SELF_TEST_TIMEOUT_MS);

    try {
      window.postMessage(Object.freeze({
        d1V3PageSelfTest: selfTestId
      }), location.origin);
    } catch {
      finish('V3_SELF_POST_FAILED_NO_RPC', 'The page-only message could not be posted. No Island RPC request was sent.');
    }
  }, { once: true });
})();
