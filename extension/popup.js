// Popup logic lives in an external file: Manifest V3 CSP blocks inline
// scripts in extension pages. The signer only answers allowlisted origins,
// so this extension's own origin (chrome-extension://<id>, shown on error)
// must be added to allowed-origins.txt / AGENT_WALLET_ALLOWED_ORIGINS.
const addrEl = document.getElementById('addr');
const histEl = document.getElementById('hist');
const SIGNER = 'http://127.0.0.1:8791';

async function call(path, body) {
  const r = await fetch(SIGNER + path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const j = await r.json();
  if (j.error) throw new Error(j.error.message || 'signer error');
  return j;
}

(async () => {
  try {
    const j = await call('/rpc', { method: 'eth_accounts', params: [] });
    addrEl.textContent = (j.result && j.result[0]) || '-';
  } catch (e) {
    addrEl.textContent = 'signer tidak menjawab: ' + e.message +
      ' (tambah origin ' + location.origin + ' ke allowed-origins.txt)';
  }
  try {
    const j = await call('/history', {});
    histEl.textContent = (j.result && j.result.length)
      ? JSON.stringify(j.result, null, 1) : '-';
  } catch (e) {
    histEl.textContent = 'riwayat tidak terbaca: ' + e.message;
  }
})();
