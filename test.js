// Smoke + gate tests. No network, no real key (approval files in a temp dir).
const fs = require('fs'), os = require('os'), path = require('path'), crypto = require('crypto');
process.chdir(__dirname);
for (const f of ['sign.js', 'gate.js', 'contract-check.js', 'contract-deep.js', 'signer-server.js', 'wc-signer.js', 'proxy-relay.js', 'mirror.js', 'extension/inject.js']) new Function(fs.readFileSync(f, 'utf8'));
JSON.parse(fs.readFileSync('extension/manifest.json')); JSON.parse(fs.readFileSync('package.json'));

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wallet-gate-'));
process.env.WALLET_APPROVAL_DIR = dir;
const gate = require('./gate');
const exp = () => Date.now() + 60000;
const put = (n, o) => fs.writeFileSync(path.join(dir, n), JSON.stringify(o));
const throws = (fn, label) => { try { fn(); } catch { return; } throw new Error('harusnya ditolak: ' + label); };

// typed-data: spender+chain bound, one-time
const typed = { domain: { chainId: 57073, verifyingContract: '0x1111111111111111111111111111111111111111' }, primaryType: 'Permit', message: { spender: '0x2222222222222222222222222222222222222222' } };
throws(() => gate.checkTyped(typed, 57073), 'typed tanpa approval');
put('approve-typed.json', { chainId: 57073, spender: '0x3333333333333333333333333333333333333333', expiresAt: exp() });
throws(() => gate.checkTyped(typed, 57073), 'typed spender beda');
put('approve-typed.json', { chainId: 1, spender: typed.message.spender, expiresAt: exp() });
throws(() => gate.checkTyped(typed, 57073), 'typed chain beda');
put('approve-typed.json', { chainId: 57073, spender: typed.message.spender, expiresAt: exp() });
gate.checkTyped(typed, 57073);
throws(() => gate.checkTyped(typed, 57073), 'typed approval sekali pakai');
// Permit2 nested spender
const p2 = { domain: { chainId: 57073 }, primaryType: 'PermitSingle', message: { details: { spender: typed.message.spender } } };
put('approve-typed.json', { chainId: 57073, spender: typed.message.spender, expiresAt: exp() });
gate.checkTyped(p2, 57073);

// tx: chainId wajib, danger selector bound
const approveTx = { to: '0x4444444444444444444444444444444444444444', data: '0x095ea7b3' + '00'.repeat(64), value: '0x0' };
put('approve.json', { chainId: 57073, ...approveTx, value: 0, expiresAt: exp() });
throws(() => gate.checkTx(approveTx, 57073), 'approve() tanpa allowDanger');
put('approve.json', { ...approveTx, value: 0, allowDanger: '0x095ea7b3', expiresAt: exp() });
throws(() => gate.checkTx(approveTx, 57073), 'tx tanpa chainId');
put('approve.json', { chainId: 57073, ...approveTx, value: 0, allowDanger: '0x095ea7b3', expiresAt: exp() });
gate.checkTx(approveTx, 57073);

// solana: hash bound
const msg = Buffer.from('hello');
put('approve-solana.json', { messageHash: '00', expiresAt: exp() });
throws(() => gate.checkSolana(msg), 'solana hash beda');
put('approve-solana.json', { messageHash: crypto.createHash('sha256').update(msg).digest('hex'), expiresAt: exp() });
gate.checkSolana(msg);

// origin allowlist
if (gate.originOk('https://evil.example')) throw new Error('origin asing harus ditolak');
fs.writeFileSync(path.join(dir, 'allowed-origins.txt'), 'https://app.example\n');
if (!gate.originOk('https://app.example')) throw new Error('origin allowlist harus lolos');
if (!gate.originOk(undefined)) throw new Error('tanpa origin (tool lokal) harus lolos');

fs.rmSync(dir, { recursive: true, force: true });
console.log('smoke + gate OK');
