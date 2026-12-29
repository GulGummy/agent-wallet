// Approval gates shared by signer-server.js and wc-signer.js.
// Every approval is a one-time JSON file in WALLET_APPROVAL_DIR (default
// /tmp/wallet-direct), claimed atomically by rename before use, bound to the
// exact request, and must carry expiresAt (epoch ms, max 15 min ahead).
// Formats:
//   approve.json        {chainId,to,data,value,expiresAt,allowDanger?}
//   approve-typed.json  {chainId,spender,verifyingContract?,expiresAt}
//                       (spender required when the message names one;
//                        otherwise verifyingContract+primaryType bind it)
//   approve-sign.json   {messageHash,expiresAt}  messageHash=keccak256(bytes)
//   approve-solana.json {messageHash,expiresAt}  messageHash=sha256 hex
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const DIR = process.env.WALLET_APPROVAL_DIR || '/tmp/wallet-direct';
const MAX_TTL = 15 * 60 * 1000;

function claim(name) {
  const src = path.join(DIR, name), dst = src + '.claimed.' + crypto.randomBytes(4).toString('hex');
  try { fs.renameSync(src, dst); } catch { return null; } // absent or already claimed
  try {
    const ap = JSON.parse(fs.readFileSync(dst, 'utf8'));
    const now = Date.now();
    if (!ap.expiresAt || ap.expiresAt < now || ap.expiresAt > now + MAX_TTL)
      throw new Error(name + ' kedaluwarsa / expiresAt tidak valid (maks 15 menit)');
    return ap;
  } finally { try { fs.unlinkSync(dst); } catch {} }
}
function need(ap, what) { if (!ap) throw new Error('STOP ' + what + ' butuh approval user'); return ap; }
const eq = (a, b) => String(a || '').toLowerCase() === String(b || '').toLowerCase();

// --- typed data ---
function typedSpenders(t) {
  const m = t.message || {}, out = [];
  if (m.spender) out.push(m.spender);
  if (m.details && m.details.spender) out.push(m.details.spender); // Permit2 single
  if (Array.isArray(m.details)) for (const d of m.details) if (d.spender) out.push(d.spender); // Permit2 batch
  return out;
}
function checkTyped(t, chainId) {
  const ap = need(claim('approve-typed.json'), 'typed-data');
  const domChain = t.domain && t.domain.chainId != null ? Number(t.domain.chainId) : chainId;
  if (Number(ap.chainId) !== domChain || Number(ap.chainId) !== Number(chainId))
    throw new Error('STOP approval typed-data chain tidak cocok');
  const spenders = typedSpenders(t);
  if (spenders.length) {
    if (!ap.spender || !spenders.every(s => eq(s, ap.spender)))
      throw new Error('STOP approval typed-data spender tidak cocok: ' + spenders.join(','));
  } else {
    if (!eq(ap.verifyingContract, t.domain && t.domain.verifyingContract) || ap.primaryType !== t.primaryType)
      throw new Error('STOP approval typed-data verifyingContract/primaryType tidak cocok');
  }
  return ap;
}
// --- personal_sign ---
function checkSign(bytes) {
  const { ethers } = require('ethers');
  const ap = need(claim('approve-sign.json'), 'personal_sign');
  if (!eq(ap.messageHash, ethers.keccak256(bytes)))
    throw new Error('STOP approval personal_sign messageHash tidak cocok');
  return ap;
}
// --- solana signMessage ---
function checkSolana(msgBuf) {
  const ap = need(claim('approve-solana.json'), 'solana sign');
  const h = crypto.createHash('sha256').update(msgBuf).digest('hex');
  if (!eq(ap.messageHash, h)) throw new Error('STOP approval solana messageHash tidak cocok');
  return ap;
}
// --- transaction (+ contract-check danger binding) ---
function checkTx(tx, chainId) {
  const value = BigInt(tx.value || '0x0');
  const cc = require('./contract-check').check(tx);
  const ap = need(claim('approve.json'), 'tx ' + tx.to + ' value ' + value);
  if (Number(ap.chainId) !== Number(chainId)) throw new Error('STOP approval tx chainId wajib & harus cocok');
  if (!eq(ap.to, tx.to) || (ap.data || '0x') !== (tx.data || '0x') || BigInt(ap.value || 0) !== value)
    throw new Error('STOP approval tx to/data/value tidak cocok');
  if (cc.block && !eq(ap.allowDanger, cc.selector))
    throw new Error('STOP fungsi bahaya ' + cc.danger + ' (' + cc.selector + ') butuh allowDanger di approval');
  return { ap, value, cc };
}
// --- origin allowlist: env AGENT_WALLET_ALLOWED_ORIGINS (comma) or
//     $WALLET_APPROVAL_DIR/allowed-origins.txt (one per line, read per request).
//     No Origin header = local tool (curl), allowed. Browser origins must match exactly.
function allowedOrigins() {
  const out = new Set((process.env.AGENT_WALLET_ALLOWED_ORIGINS || '').split(',').map(s => s.trim()).filter(Boolean));
  try { for (const l of fs.readFileSync(path.join(DIR, 'allowed-origins.txt'), 'utf8').split('\n')) if (l.trim()) out.add(l.trim()); } catch {}
  return out;
}
function originOk(origin) { return !origin || allowedOrigins().has(origin); }

module.exports = { DIR, claim, checkTyped, checkSign, checkSolana, checkTx, typedSpenders, originOk, allowedOrigins };
