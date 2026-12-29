// Approval gates shared by signer-server.js, wc-signer.js and the CLIs
// (sign.js, solana-signer.js). Every approval is a one-time JSON file in
// WALLET_APPROVAL_DIR (default /tmp/wallet-direct), bound to the exact
// request AND the requesting origin, must carry expiresAt (epoch ms, max
// 15 min ahead), and is claimed atomically by rename only after it
// validates -- a mismatched request does not burn a legitimate approval.
// Formats:
//   approve.json        {origin,chainId,to,data,value,maxGas,expiresAt,allowDanger?}
//   approve-typed.json  {origin,chainId,verifyingContract,typedHash,spender?,
//                        authorities?,amounts?,tokens?,expiresAt}
//                       typedHash = gate.typedDigest(typedData) binds the
//                       whole message (amount, token, deadline, ...);
//                       amounts/tokens must also match exactly when present.
//   approve-sign.json   {origin,messageHash,expiresAt}  messageHash=keccak256(bytes)
//   approve-solana.json {origin,messageHash,expiresAt}  messageHash=sha256 hex
//   approve-wc.json     {origin,expiresAt}  WalletConnect session pairing,
//                       origin = proposer metadata url. No auto-approve.
// Origin values: browser Origin header, WalletConnect peer url, 'cli' for
// the local CLIs, 'local' for local tools without an Origin header.
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const DIR = process.env.WALLET_APPROVAL_DIR || '/tmp/wallet-direct';
const MAX_TTL = 15 * 60 * 1000;

function parseApproval(raw, name) {
  const ap = JSON.parse(raw), now = Date.now();
  if (!ap.expiresAt || ap.expiresAt < now || ap.expiresAt > now + MAX_TTL)
    throw new Error(name + ' kedaluwarsa / expiresAt tidak valid (maks 15 menit)');
  return ap;
}
// Validate first (peek), claim by rename second, re-validate the claimed
// copy. A request that does not match leaves the approval in place.
function claim(name, validate) {
  const src = path.join(DIR, name);
  let raw;
  try { raw = fs.readFileSync(src, 'utf8'); } catch { return null; }
  validate(parseApproval(raw, name)); // throws without consuming
  const dst = src + '.claimed.' + crypto.randomBytes(4).toString('hex');
  try { fs.renameSync(src, dst); } catch { return null; } // raced: already claimed
  try {
    const ap = parseApproval(fs.readFileSync(dst, 'utf8'), name);
    validate(ap);
    return ap;
  } finally { try { fs.unlinkSync(dst); } catch {} }
}
function need(name, what, validate) {
  const ap = claim(name, validate);
  if (!ap) throw new Error('STOP ' + what + ' butuh approval user (' + name + ')');
  return ap;
}
const eq = (a, b) => String(a || '').toLowerCase() === String(b || '').toLowerCase();
function checkOrigin(ap, origin, what) {
  if (!origin || ap.origin !== origin)
    throw new Error('STOP approval ' + what + ' origin tidak cocok (minta: ' + origin + ', approval: ' + ap.origin + ')');
}
const normInt = v => { try { return BigInt(v).toString(); } catch { return String(v); } };
const multisetEq = (a, b, norm) => Array.isArray(a) && a.length === b.length &&
  a.map(norm).sort().join('|') === b.map(norm).sort().join('|');

// --- typed data ---
function canonical(v) {
  if (Array.isArray(v)) return '[' + v.map(canonical).join(',') + ']';
  if (v && typeof v === 'object')
    return '{' + Object.keys(v).sort().map(k => JSON.stringify(k) + ':' + canonical(v[k])).join(',') + '}';
  return JSON.stringify(v);
}
function typedDigest(t) {
  const body = canonical({ domain: t.domain || {}, primaryType: t.primaryType || '', message: t.message || {} });
  return crypto.createHash('sha256').update(body).digest('hex');
}
const ADDR = /^0x[0-9a-fA-F]{40}$/;
function typedFields(t) {
  const authorities = [], amounts = [], tokens = [];
  (function walk(v) {
    if (Array.isArray(v)) return v.forEach(walk);
    if (!v || typeof v !== 'object') return;
    for (const [k, val] of Object.entries(v)) {
      if (['spender', 'operator', 'delegatee'].includes(k) && ADDR.test(String(val))) authorities.push(String(val).toLowerCase());
      else if (['amount', 'value', 'amountIn', 'maxAmount'].includes(k) && /^\d+$/.test(String(val))) amounts.push(normInt(val));
      else if (['token', 'tokenAddress', 'asset', 'currency'].includes(k) && ADDR.test(String(val))) tokens.push(String(val).toLowerCase());
      else walk(val);
    }
  })(t.message || {});
  return { authorities, amounts, tokens };
}
function typedSpenders(t) { return typedFields(t).authorities; }
function checkTyped(t, chainId, origin) {
  const dom = t.domain || {}, f = typedFields(t), digest = typedDigest(t);
  const detail = 'chainId=' + dom.chainId + ' verifyingContract=' + dom.verifyingContract +
    ' spender=' + (f.authorities.join(',') || '-') + ' amounts=' + (f.amounts.join(',') || '-') +
    ' tokens=' + (f.tokens.join(',') || '-') + ' typedHash=' + digest + ' origin=' + origin;
  if (dom.chainId == null) throw new Error('STOP typed-data tanpa domain.chainId ditolak (replay lintas chain). ' + detail);
  if (!dom.verifyingContract) throw new Error('STOP typed-data tanpa verifyingContract ditolak. ' + detail);
  return need('approve-typed.json', 'typed-data. ' + detail, ap => {
    checkOrigin(ap, origin, 'typed-data');
    if (Number(ap.chainId) !== Number(dom.chainId) || Number(ap.chainId) !== Number(chainId))
      throw new Error('STOP approval typed-data chain tidak cocok. ' + detail);
    if (!eq(ap.verifyingContract, dom.verifyingContract))
      throw new Error('STOP approval typed-data verifyingContract tidak cocok. ' + detail);
    if (!eq(ap.typedHash, digest))
      throw new Error('STOP approval typed-data typedHash tidak cocok (jumlah/token/isi berubah?). ' + detail);
    if (f.authorities.length && !multisetEq(ap.authorities, f.authorities, s => String(s).toLowerCase()) &&
        !f.authorities.every(s => eq(s, ap.spender)))
      throw new Error('STOP approval typed-data spender/operator tidak cocok. ' + detail);
    if (f.amounts.length && !multisetEq(ap.amounts, f.amounts, normInt))
      throw new Error('STOP approval typed-data amounts tidak cocok. ' + detail);
    if (f.tokens.length && !multisetEq(ap.tokens, f.tokens, s => String(s).toLowerCase()))
      throw new Error('STOP approval typed-data tokens tidak cocok. ' + detail);
  });
}
// --- personal_sign ---
function checkSign(bytes, origin) {
  const { ethers } = require('ethers');
  const h = ethers.keccak256(bytes);
  return need('approve-sign.json', 'personal_sign messageHash=' + h + ' origin=' + origin, ap => {
    checkOrigin(ap, origin, 'personal_sign');
    if (!eq(ap.messageHash, h)) throw new Error('STOP approval personal_sign messageHash tidak cocok: ' + h);
  });
}
// --- solana signMessage ---
function checkSolana(msgBuf, origin) {
  const h = crypto.createHash('sha256').update(msgBuf).digest('hex');
  return need('approve-solana.json', 'solana sign messageHash=' + h + ' origin=' + origin, ap => {
    checkOrigin(ap, origin, 'solana sign');
    if (!eq(ap.messageHash, h)) throw new Error('STOP approval solana messageHash tidak cocok: ' + h);
  });
}
// --- WalletConnect session pairing (never auto-approve) ---
function checkWcSession(origin) {
  return need('approve-wc.json', 'sesi WalletConnect origin=' + origin, ap => checkOrigin(ap, origin, 'sesi WalletConnect'));
}
// --- transaction (+ contract-check danger binding, gas cap) ---
function checkTx(tx, chainId, origin) {
  const value = BigInt(tx.value || '0x0');
  const gasReq = tx.gas != null ? BigInt(tx.gas) : (tx.gasLimit != null ? BigInt(tx.gasLimit) : null);
  const cc = require('./contract-check').check(tx);
  let maxGas;
  const ap = need('approve.json', 'tx ' + tx.to + ' value ' + value + ' origin=' + origin, a => {
    checkOrigin(a, origin, 'tx');
    if (Number(a.chainId) !== Number(chainId)) throw new Error('STOP approval tx chainId wajib & harus cocok');
    if (!eq(a.to, tx.to) || (a.data || '0x') !== (tx.data || '0x') || BigInt(a.value || 0) !== value)
      throw new Error('STOP approval tx to/data/value tidak cocok');
    maxGas = a.maxGas != null ? BigInt(a.maxGas) : 0n;
    if (maxGas <= 0n) throw new Error('STOP approval tx wajib maxGas > 0');
    if (gasReq != null && gasReq > maxGas)
      throw new Error('STOP gas diminta ' + gasReq + ' melebihi maxGas approval ' + maxGas);
    if (cc.block && !eq(a.allowDanger, cc.selector))
      throw new Error('STOP fungsi bahaya ' + cc.danger + ' (' + cc.selector + ') butuh allowDanger di approval');
  });
  return { ap, value, cc, maxGas, gasLimit: gasReq };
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

module.exports = { DIR, claim, checkTyped, checkSign, checkSolana, checkTx, checkWcSession, typedSpenders, typedFields, typedDigest, originOk, allowedOrigins };
if (require.main === module && process.argv[2] === 'typed-hash')
  console.log(typedDigest(JSON.parse(process.argv[3])));
