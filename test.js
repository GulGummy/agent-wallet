// Smoke + gate tests. No network, no real key (approval files in a temp dir).
const fs = require('fs'), os = require('os'), path = require('path'), crypto = require('crypto');
process.chdir(__dirname);
for (const f of ['sign.js', 'gate.js', 'contract-check.js', 'contract-deep.js', 'signer-server.js', 'wc-signer.js', 'solana-signer.js', 'proxy-relay.js', 'mirror.js', 'extension/inject.js']) new Function(fs.readFileSync(f, 'utf8'));
JSON.parse(fs.readFileSync('extension/manifest.json')); JSON.parse(fs.readFileSync('package.json'));

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wallet-gate-'));
process.env.WALLET_APPROVAL_DIR = dir;
const gate = require('./gate');
const exp = () => Date.now() + 60000;
const put = (n, o) => fs.writeFileSync(path.join(dir, n), JSON.stringify(o), { mode: 0o600 });
const exists = n => fs.existsSync(path.join(dir, n));
const throws = (fn, label) => { try { fn(); } catch { return; } throw new Error('harusnya ditolak: ' + label); };
const ORIGIN = 'https://app.example';
const SPENDER = '0x2222222222222222222222222222222222222222';
const TOKEN = '0x5555555555555555555555555555555555555555';
const VC = '0x1111111111111111111111111111111111111111';

// typed-data: origin+chain+verifyingContract+spender+amount+token+typedHash bound, one-time
const typed = { domain: { chainId: 57073, verifyingContract: VC }, primaryType: 'Permit', message: { spender: SPENDER, value: '1000' } };
const typedAp = (t, extra) => ({ origin: ORIGIN, chainId: 57073, verifyingContract: t.domain.verifyingContract, spender: SPENDER, amounts: ['1000'], typedHash: gate.typedDigest(t), expiresAt: exp(), ...extra });
throws(() => gate.checkTyped(typed, 57073, ORIGIN), 'typed tanpa approval');
put('approve-typed.json', typedAp(typed, { spender: '0x3333333333333333333333333333333333333333' }));
throws(() => gate.checkTyped(typed, 57073, ORIGIN), 'typed spender beda');
if (!exists('approve-typed.json')) throw new Error('approval mismatch tidak boleh hangus');
put('approve-typed.json', typedAp(typed, { chainId: 1 }));
throws(() => gate.checkTyped(typed, 57073, ORIGIN), 'typed chain beda');
put('approve-typed.json', typedAp(typed, { amounts: ['999999'] }));
throws(() => gate.checkTyped(typed, 57073, ORIGIN), 'typed amount approval beda');
// amount dinaikkan dapp setelah approval dibuat untuk 1000 -> typedHash+amounts menolak
const typedBig = JSON.parse(JSON.stringify(typed)); typedBig.message.value = '999999999';
put('approve-typed.json', typedAp(typed));
throws(() => gate.checkTyped(typedBig, 57073, ORIGIN), 'typed amount dinaikkan');
put('approve-typed.json', typedAp(typed, { origin: 'https://evil.example' }));
throws(() => gate.checkTyped(typed, 57073, ORIGIN), 'typed origin beda');
put('approve-typed.json', typedAp(typed, { verifyingContract: TOKEN }));
throws(() => gate.checkTyped(typed, 57073, ORIGIN), 'typed verifyingContract beda');
put('approve-typed.json', typedAp(typed));
gate.checkTyped(typed, 57073, ORIGIN);
throws(() => gate.checkTyped(typed, 57073, ORIGIN), 'typed approval sekali pakai');
// types diganti (isi sama) -> typedHash berubah -> ditolak
const typedT = { ...typed, types: { Permit: [{ name: 'spender', type: 'address' }, { name: 'value', type: 'uint256' }] } };
const typedT2 = { ...typed, types: { Permit: [{ name: 'spender', type: 'address' }, { name: 'value', type: 'uint160' }] } };
if (gate.typedDigest(typedT) === gate.typedDigest(typedT2)) throw new Error('types harus masuk typedHash');
put('approve-typed.json', typedAp(typedT));
throws(() => gate.checkTyped(typedT2, 57073, ORIGIN), 'typed types diganti');
put('approve-typed.json', typedAp(typedT));
gate.checkTyped(typedT, 57073, ORIGIN);
// tanpa domain.chainId / verifyingContract ditolak walau approval ada
put('approve-typed.json', typedAp(typed));
throws(() => gate.checkTyped({ domain: { verifyingContract: VC }, primaryType: 'Permit', message: typed.message }, 57073, ORIGIN), 'typed tanpa chainId domain');
throws(() => gate.checkTyped({ domain: { chainId: 57073 }, primaryType: 'Permit', message: typed.message }, 57073, ORIGIN), 'typed tanpa verifyingContract');
// Permit2 nested token+amount+spender
const p2 = { domain: { chainId: 57073, verifyingContract: VC }, primaryType: 'PermitSingle', message: { details: { token: TOKEN, amount: '500', expiration: 9999999999 }, spender: SPENDER, sigDeadline: 9999999999 } };
put('approve-typed.json', { origin: ORIGIN, chainId: 57073, verifyingContract: VC, spender: SPENDER, amounts: ['500'], tokens: [TOKEN], typedHash: gate.typedDigest(p2), expiresAt: exp() });
gate.checkTyped(p2, 57073, ORIGIN);
const p2tok = JSON.parse(JSON.stringify(p2)); p2tok.message.details.token = VC;
put('approve-typed.json', { origin: ORIGIN, chainId: 57073, verifyingContract: VC, spender: SPENDER, amounts: ['500'], tokens: [TOKEN], typedHash: gate.typedDigest(p2), expiresAt: exp() });
throws(() => gate.checkTyped(p2tok, 57073, ORIGIN), 'permit2 token diganti');

// tx: origin+chainId wajib, maxGas cap, danger selector bound
const approveTx = { to: '0x4444444444444444444444444444444444444444', data: '0x095ea7b3' + '00'.repeat(64), value: '0x0', gas: 100000, maxFeePerGas: 1000000000 };
const txAp = extra => ({ origin: ORIGIN, chainId: 57073, to: approveTx.to, data: approveTx.data, value: 0, maxGas: 200000, maxFeePerGas: 2000000000, maxTotalFee: '400000000000000', allowDanger: '0x095ea7b3', expiresAt: exp(), ...extra });
put('approve.json', txAp({ allowDanger: undefined }));
throws(() => gate.checkTx(approveTx, 57073, ORIGIN), 'approve() tanpa allowDanger');
put('approve.json', txAp({ chainId: undefined }));
throws(() => gate.checkTx(approveTx, 57073, ORIGIN), 'tx tanpa chainId');
put('approve.json', txAp({ maxGas: undefined }));
throws(() => gate.checkTx(approveTx, 57073, ORIGIN), 'tx tanpa maxGas');
put('approve.json', txAp({ maxGas: 50000 }));
throws(() => gate.checkTx(approveTx, 57073, ORIGIN), 'tx gas melebihi maxGas');
if (!exists('approve.json')) throw new Error('approval tx mismatch tidak boleh hangus');
put('approve.json', txAp({ maxFeePerGas: undefined }));
throws(() => gate.checkTx(approveTx, 57073, ORIGIN), 'tx tanpa maxFeePerGas');
put('approve.json', txAp({ maxTotalFee: undefined }));
throws(() => gate.checkTx(approveTx, 57073, ORIGIN), 'tx tanpa maxTotalFee');
put('approve.json', txAp({ maxFeePerGas: 500000000 })); // harga jaringan 1 gwei > cap 0.5
throws(() => gate.checkTx(approveTx, 57073, ORIGIN), 'tx harga gas melebihi cap');
put('approve.json', txAp({ maxTotalFee: '100000000000000' })); // 100k gas x 1 gwei = 1e14... sama; pakai di bawahnya
throws(() => gate.checkTx({ ...approveTx, gas: 200000 }, 57073, ORIGIN), 'tx total fee melebihi cap');
put('approve.json', txAp({ origin: 'https://evil.example' }));
throws(() => gate.checkTx(approveTx, 57073, ORIGIN), 'tx origin beda');
put('approve.json', txAp());
const r = gate.checkTx(approveTx, 57073, ORIGIN);
if (r.maxGas !== 200000n || r.maxFeePerGas !== 2000000000n || r.maxTotalFee !== 400000000000000n) throw new Error('cap gas/fee harus terbaca');
throws(() => gate.checkTx(approveTx, 57073, ORIGIN), 'tx approval sekali pakai');

// WalletConnect session: no auto-approve, origin bound, one-time
throws(() => gate.checkWcSession(ORIGIN), 'wc sesi tanpa approval');
put('approve-wc.json', { origin: 'https://evil.example', expiresAt: exp() });
throws(() => gate.checkWcSession(ORIGIN), 'wc sesi origin beda');
put('approve-wc.json', { origin: ORIGIN, expiresAt: exp() });
gate.checkWcSession(ORIGIN);
throws(() => gate.checkWcSession(ORIGIN), 'wc approval sekali pakai');

// solana: hash+origin bound
const msg = Buffer.from('hello');
const solHash = crypto.createHash('sha256').update(msg).digest('hex');
put('approve-solana.json', { origin: 'cli', messageHash: '00', expiresAt: exp() });
throws(() => gate.checkSolana(msg, 'cli'), 'solana hash beda');
put('approve-solana.json', { origin: ORIGIN, messageHash: solHash, expiresAt: exp() });
throws(() => gate.checkSolana(msg, 'cli'), 'solana origin beda (approval situs untuk CLI)');
put('approve-solana.json', { origin: 'cli', messageHash: solHash, expiresAt: exp() });
gate.checkSolana(msg, 'cli');

// multicall membungkus approve: allowDanger harus lengkap (luar + dalam)
const w32 = n => BigInt(n).toString(16).padStart(64, '0');
const innerApprove = '095ea7b3' + '00'.repeat(64);
const mcData = '0xac9650d8' + w32(32) + w32(1) + w32(32) + w32(innerApprove.length / 2) + innerApprove.padEnd(160, '0');
const mcTx = { to: approveTx.to, data: mcData, value: '0x0', gas: 100000, maxFeePerGas: 1000000000 };
const mcAp = extra => ({ origin: ORIGIN, chainId: 57073, to: mcTx.to, data: mcData, value: 0, maxGas: 200000, maxFeePerGas: 2000000000, maxTotalFee: '400000000000000', expiresAt: exp(), ...extra });
const cc = require('./contract-check').check(mcTx);
if (cc.dangers.map(d => d.selector).join() !== '0xac9650d8,0x095ea7b3') throw new Error('multicall harus temukan approve di dalam: ' + JSON.stringify(cc));
put('approve.json', mcAp({ allowDanger: '0xac9650d8' }));
throws(() => gate.checkTx(mcTx, 57073, ORIGIN), 'multicall allowDanger cuma luar');
put('approve.json', mcAp({ allowDanger: ['0xac9650d8', '0x095ea7b3'] }));
gate.checkTx(mcTx, 57073, ORIGIN);
// aggregate3 membungkus transferFrom
const innerTF = '23b872dd' + '00'.repeat(96);
const aggData = '0x82ad56cb' + w32(32) + w32(1) + w32(32) + '44'.repeat(20).padStart(64, '0') + w32(1) + w32(96) + w32(innerTF.length / 2) + innerTF.padEnd(224, '0');
const cc2 = require('./contract-check').check({ data: aggData, value: 0 });
if (cc2.dangers.map(d => d.selector).join() !== '0x82ad56cb,0x23b872dd') throw new Error('aggregate3 harus temukan transferFrom: ' + JSON.stringify(cc2));

// folder/file approval: permission ketat, symlink ditolak
if ((fs.statSync(dir).mode & 0o777) !== 0o700) throw new Error('folder approval harus 0700');
put('approve-wc.json', { origin: ORIGIN, expiresAt: exp() });
fs.chmodSync(path.join(dir, 'approve-wc.json'), 0o644);
throws(() => gate.checkWcSession(ORIGIN), 'approval 0644 harus ditolak');
fs.rmSync(path.join(dir, 'approve-wc.json'));
fs.symlinkSync('/etc/hostname', path.join(dir, 'approve-wc.json'));
throws(() => gate.checkWcSession(ORIGIN), 'approval symlink harus ditolak');
fs.rmSync(path.join(dir, 'approve-wc.json'));

// origin allowlist
if (gate.originOk('https://evil.example')) throw new Error('origin asing harus ditolak');
fs.writeFileSync(path.join(dir, 'allowed-origins.txt'), 'https://app.example\n', { mode: 0o600 });
if (!gate.originOk('https://app.example')) throw new Error('origin allowlist harus lolos');
if (!gate.originOk(undefined)) throw new Error('tanpa origin (tool lokal) harus lolos');

fs.rmSync(dir, { recursive: true, force: true });
console.log('smoke + gate OK');
