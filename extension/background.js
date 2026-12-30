// Background service worker relay. Page CSP (connect-src) blocks the
// injected provider from fetching the local signer directly, so requests
// go: page -> content script -> here -> signer. The dapp origin sent to
// the signer is derived from sender.tab.url (set by the browser, not by
// page JS), so a page cannot claim another origin. Signer still enforces
// its allowlist + one-time approval gates unchanged.
const SIGNER = 'http://127.0.0.1:8791';
const PATHS = new Set(['/rpc', '/solana-address', '/solana-sign']);
chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  (async () => {
    try {
      if (!msg || msg.type !== 'agent-wallet-relay' || !PATHS.has(msg.path))
        throw new Error('relay ditolak');
      if (sender.id !== chrome.runtime.id || !sender.tab || !sender.tab.url)
        throw new Error('relay hanya dari tab dapp');
      const origin = new URL(sender.tab.url).origin;
      const init = { method: msg.path === '/solana-address' ? 'GET' : 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Agent-Wallet-Origin': origin } };
      if (init.method === 'POST') init.body = JSON.stringify(msg.body || {});
      const r = await fetch(SIGNER + msg.path, init);
      sendResponse(await r.json());
    } catch (e) {
      sendResponse({ error: { code: 4001, message: 'signer tidak menjawab: ' + e.message } });
    }
  })();
  return true; // async sendResponse
});
