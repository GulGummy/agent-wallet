// Isolated-world bridge: window.postMessage (MAIN-world provider) <->
// chrome.runtime messaging (background relay). No signer fetch here, so
// page CSP cannot block it. Only same-window messages with our marker.
window.addEventListener('message', (ev) => {
  if (ev.source !== window || !ev.data || ev.data.__agentWallet !== 'request') return;
  const { id, path, body } = ev.data;
  chrome.runtime.sendMessage({ type: 'agent-wallet-relay', path, body }, (resp) => {
    const out = chrome.runtime.lastError
      ? { error: { code: 4001, message: chrome.runtime.lastError.message } } : resp;
    window.postMessage({ __agentWallet: 'response', id, resp: out }, window.location.origin);
  });
});
