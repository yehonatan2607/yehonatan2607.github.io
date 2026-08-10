(() => {
  'use strict';

  const status = document.getElementById('status');
  const detail = document.getElementById('detail');
  const runButton = document.getElementById('run-canary');
  let fired = false;

  const show = (headline, explanation) => {
    status.textContent = headline;
    detail.textContent = explanation;
  };

  runButton.addEventListener('click', () => {
    if (fired) return;
    fired = true;
    runButton.disabled = true;
    const sessionId = crypto.randomUUID();
    const senderId = `d1-safe-probe-${crypto.randomUUID()}`;
    let finished = false;

    const finish = (headline, explanation) => {
      if (finished) return;
      finished = true;
      clearTimeout(timeout);
      window.removeEventListener('message', onMessage);
      show(headline, explanation);
    };

    const onMessage = (event) => {
      if (event.source !== window || event.origin !== location.origin) return;
      const envelope = event.data;
      if (!envelope || envelope.sessionId !== sessionId || typeof envelope.senderId !== 'string' || !envelope.senderId || envelope.senderId === senderId) return;

      const rpcResult = envelope.data;
      if (!rpcResult || typeof rpcResult !== 'object') return;
      const hasResponse = Object.prototype.hasOwnProperty.call(rpcResult, 'response');
      const hasError = Object.prototype.hasOwnProperty.call(rpcResult, 'error');
      if (!hasResponse && !hasError) return;

      if (rpcResult.error != null) {
        finish(
          'ERROR_INCONCLUSIVE',
          'The bridge replied, but successful Password Manager method execution was not confirmed. The error text was intentionally not displayed or retained. Stop after this one request.'
        );
      } else if (rpcResult.response === false) {
        finish(
          'PASS_EXACT_FALSE',
          'Confirmed: this page reached passwordManager.isReauthEnabledForAction with an empty action. No datastore, identifier, secret value, or master key was requested.'
        );
      } else {
        finish(
          'UNEXPECTED_DISCARDED',
          'An unexpected response was neither inspected, serialized, displayed, nor transmitted. Stop testing and review the browser state.'
        );
      }
    };

    window.addEventListener('message', onMessage);
    const timeout = setTimeout(() => {
      finish(
        'TIMEOUT_INCONCLUSIVE',
        'No matching response arrived within 5 seconds. No additional request was sent.'
      );
    }, 5000);

    window.postMessage({
      sessionId,
      senderId,
      data: {
        module: 'passwordManager',
        method: 'isReauthEnabledForAction',
        parameters: [''],
        type: 'runtime-rpc-message'
      }
    }, location.origin);
  }, { once: true });
})();
