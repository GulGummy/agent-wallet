// Integration test: real signer-server process, dummy keys, localhost only.
// No external network: every case either stays local (accounts/chain/sign)
// or is rejected by validation before any RPC call.
const fs = require('fs'), os = require('os'), path = require('path'),
  crypto = require('crypto'), net = require('net');
const { spawn } = require('child_process');
const { ethers } = require('ethers');
process.chdir(__dirname);
const assert = (c, label) => { if (!c) throw new Error('integration FAIL: ' + label); };

(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wallet-int-'));
  const approvals = path.join(dir, 'approvals'); fs.mkdirSync(approvals, { mode: 0o700 });
  const A = 'https://app.example', B = 'https://other.example', EVIL = 'https://evil.example';
  fs.writeFileSync(path.join(approvals, 'allowed-origins.txt'), A + '\n' + B + '\nchrome-extension://testext\n', { mode: 0o600 });
  // dummy EVM key (well-known test key #0 pattern, no funds anywhere)
  const evmKey = '0x' + '11'.repeat(32);
  fs.writeFileSync(path.join(dir, 'evm.key'), evmKey, { mode: 0o600 });
  const evmAddr = new ethers.Wallet(evmKey).address;
  // dummy Solana keypair: seed + derived public half
  const { publicKey, privateKey } = crypto.generateKeyPairSync('ed25519');
  const seed = privateKey.export({ format: 'der', type: 'pkcs8' }).subarray(-32);
  const pub = publicKey.export({ format: 'der', type: 'spki' }).subarray(-32);
  fs.writeFileSync(path.join(dir, 'solana.json'), JSON.stringify([...seed, ...pub]), { mode: 0o600 });
  const validate = require('./validate');
  const solAddr = validate.parseSolanaKeypair([...seed, ...pub]).address;

  const port = await new Promise(r => { const s = net.createServer().listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => r(p)); }); });
  const child = spawn(process.execPath, ['signer-server.js'], {
    cwd: __dirname,
    env: { ...process.env, AGENT_WALLET_PORT: String(port),
      AGENT_WALLET_KEY_FILE: path.join(dir, 'evm.key'),
      AGENT_SOLANA_KEY_FILE: path.join(dir, 'solana.json'),
      WALLET_APPROVAL_DIR: approvals },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let out = '';
  child.stdout.on('data', d => out += d); child.stderr.on('data', d => out += d);
  const base = 'http://127.0.0.1:' + port;
  try {
    for (let i = 0; i < 100 && !out.includes('listening'); i++) await new Promise(r => setTimeout(r, 50));
    assert(out.includes('listening'), 'signer start: ' + out); global.__out=()=>out;
    const rpc = async (origin, method, params = [], headers = {}) => {
      const r = await fetch(base + '/rpc', { method: 'POST',
        headers: { 'Content-Type': 'application/json', ...(origin ? { Origin: origin } : {}), ...headers },
        body: JSON.stringify({ method, params }) });
      return { status: r.status, headers: r.headers, json: await r.json() };
    };

    // 1. CORS preflight POST + Private Network Access, allowlisted only
    let r = await fetch(base + '/rpc', { method: 'OPTIONS', headers: {
      Origin: A, 'Access-Control-Request-Method': 'POST',
      'Access-Control-Request-Headers': 'content-type',
      'Access-Control-Request-Private-Network': 'true' } });
    assert(r.status === 204, 'preflight allowlist 204, dapat ' + r.status);
    assert(r.headers.get('access-control-allow-origin') === A, 'preflight ACAO exact origin');
    assert((r.headers.get('access-control-allow-methods') || '').includes('POST'), 'preflight Allow-Methods POST');
    assert(r.headers.get('access-control-allow-private-network') === 'true', 'preflight Allow-Private-Network');
    r = await fetch(base + '/rpc', { method: 'OPTIONS', headers: {
      Origin: EVIL, 'Access-Control-Request-Method': 'POST' } });
    assert(r.status === 403 && !r.headers.get('access-control-allow-origin'), 'preflight origin asing 403 tanpa ACAO');
    let res = await rpc(A, 'eth_chainId');
    assert(res.headers.get('access-control-allow-origin') === A, 'POST ACAO exact origin');
    res = await rpc(EVIL, 'eth_chainId');
    assert(res.json.error && !res.headers.get('access-control-allow-origin'), 'POST origin asing ditolak tanpa ACAO');
    // simple-request bypass: text/plain must not reach signing code
    r = await fetch(base + '/rpc', { method: 'POST', headers: { Origin: A, 'Content-Type': 'text/plain' },
      body: JSON.stringify({ method: 'eth_chainId', params: [] }) });
    assert(r.status === 415, 'POST text/plain 415, dapat ' + r.status);

    // 2. chain per request/origin: A switches, B and local do not follow
    assert((await rpc(A, 'eth_chainId')).json.result === '0xdef1', 'A default Ink 57073');
    assert((await rpc(A, 'wallet_switchEthereumChain', [{ chainId: '0x2105' }])).json.result === null, 'A switch Base');
    assert((await rpc(A, 'eth_chainId')).json.result === '0x2105', 'A sekarang Base');
    assert((await rpc(B, 'eth_chainId')).json.result === '0xdef1', 'B tetap Ink (chain per origin)');
    assert((await rpc(null, 'eth_chainId')).json.result === '0xdef1', 'local tetap Ink');
    assert((await rpc(A, 'wallet_switchEthereumChain', [{ chainId: '0x9999' }])).json.error, 'switch chain tak dikenal ditolak');
    assert((await rpc(A, 'eth_chainId')).json.result === '0x2105', 'A tidak berubah sesudah switch gagal');

    // 3. RPC validation on wallet_addEthereumChain (rejected before/without trusting it)
    for (const [label, c] of [
      ['http', { chainId: '0x1234', rpcUrls: ['http://rpc.example'] }],
      ['loopback', { chainId: '0x1234', rpcUrls: ['https://127.0.0.1/rpc'] }],
      ['private ip', { chainId: '0x1234', rpcUrls: ['https://192.168.1.1/rpc'] }],
      ['userinfo', { chainId: '0x1234', rpcUrls: ['https://user:pass@rpc.example'] }],
      ['port', { chainId: '0x1234', rpcUrls: ['https://rpc.example:8443'] }],
      ['query', { chainId: '0x1234', rpcUrls: ['https://rpc.example/?key=x'] }],
      ['chainId bukan hex', { chainId: '4660', rpcUrls: ['https://rpc.example'] }],
      ['rpcUrls kosong', { chainId: '0x1234', rpcUrls: [] }],
    ]) {
      res = await rpc(A, 'wallet_addEthereumChain', [c]);
      assert(res.json.error, 'addChain ' + label + ' harus ditolak');
    }
    // chain yang belum terdaftar tidak bisa di-switch
    assert((await rpc(A, 'wallet_switchEthereumChain', [{ chainId: '0x1234' }])).json.error, 'chain belum terdaftar tidak bisa switch');
    // verifyRpcChainId vs mock RPC lokal: cocok lolos, beda chain ditolak
    const http = require('http');
    const mockRpc = http.createServer((req, res2) => { res2.setHeader('Content-Type', 'application/json');
      res2.end(JSON.stringify({ jsonrpc: '2.0', id: 1, result: '0x2105' })); });
    await new Promise(r => mockRpc.listen(0, '127.0.0.1', r));
    const mockUrl = 'http://127.0.0.1:' + mockRpc.address().port;
    assert(await validate.verifyRpcChainId(mockUrl, 8453), 'verifyRpcChainId cocok');
    let mismatch = false;
    try { await validate.verifyRpcChainId(mockUrl, 57073); } catch { mismatch = true; }
    assert(mismatch, 'verifyRpcChainId beda chain ditolak');
    mockRpc.close();

    // 4. tx target validation happens before any RPC/network call
    for (const [label, tx] of [
      ['to pendek', { to: '0x1234', data: '0x', value: '0x0' }],
      ['to zero', { to: '0x0000000000000000000000000000000000000000', data: '0x', value: '0x0' }],
      ['deploy tanpa to', { data: '0x6000', value: '0x0' }],
      ['data ganjil', { to: evmAddr, data: '0x123', value: '0x0' }],
      ['data bukan hex', { to: evmAddr, data: 'hello', value: '0x0' }],
      ['from orang lain', { from: '0x2222222222222222222222222222222222222222', to: evmAddr, data: '0x', value: '0x0' }],
      ['value negatif', { to: evmAddr, data: '0x', value: -1 }],
    ]) {
      res = await rpc(A, 'eth_sendTransaction', [tx]);
      assert(res.json.error && /STOP/.test(res.json.error.message), 'tx ' + label + ' ditolak: ' + JSON.stringify(res.json));
    }

    // 5. personal_sign end-to-end with one-time approval, signature verifies
    const msg = ethers.hexlify(ethers.toUtf8Bytes('login test'));
    res = await rpc(A, 'personal_sign', [msg, evmAddr]);
    assert(res.json.error, 'personal_sign tanpa approval ditolak');
    fs.writeFileSync(path.join(approvals, 'approve-sign.json'), JSON.stringify({
      origin: A, messageHash: ethers.keccak256(ethers.getBytes(msg)), expiresAt: Date.now() + 60000 }), { mode: 0o600 });
    res = await rpc(A, 'personal_sign', [msg, evmAddr]);
    assert(res.json.result && ethers.verifyMessage(ethers.getBytes(msg), res.json.result) === evmAddr,
      'personal_sign approval cocok, verify true');
    res = await rpc(A, 'personal_sign', [msg, '0x2222222222222222222222222222222222222222']);
    assert(res.json.error, 'personal_sign alamat lain ditolak');

    // 6. Solana: address derived from keypair, sign verifies, mismatch rejected in unit tests
    r = await fetch(base + '/solana-address', { headers: { Origin: A } });
    assert((await r.json()).address === solAddr, 'solana-address cocok turunan keypair');
    const solMsg = [...Buffer.from('hello solana')];
    r = await fetch(base + '/solana-sign', { method: 'POST',
      headers: { Origin: A, 'Content-Type': 'application/json' }, body: JSON.stringify({ message: solMsg }) });
    assert((await r.json()).error, 'solana-sign tanpa approval ditolak');
    fs.writeFileSync(path.join(approvals, 'approve-solana.json'), JSON.stringify({
      origin: A, messageHash: crypto.createHash('sha256').update(Buffer.from(solMsg)).digest('hex'),
      expiresAt: Date.now() + 60000 }), { mode: 0o600 });
    r = await fetch(base + '/solana-sign', { method: 'POST',
      headers: { Origin: A, 'Content-Type': 'application/json' }, body: JSON.stringify({ message: solMsg }) });
    const sig = Buffer.from((await r.json()).signature);
    assert(crypto.verify(null, Buffer.from(solMsg), publicKey, sig), 'solana signature verify true');
    r = await fetch(base + '/solana-sign', { method: 'POST',
      headers: { Origin: A, 'Content-Type': 'application/json' }, body: JSON.stringify({ message: [999] }) });
    assert((await r.json()).error, 'solana message byte tidak valid ditolak');

    // 7. body cap + history origin gate still hold
    r = await fetch(base + '/rpc', { method: 'POST',
      headers: { Origin: A, 'Content-Type': 'application/json' }, body: 'x'.repeat(1024 * 1024 + 1) });
    assert(r.status === 413, 'body >1MB 413');
    r = await fetch(base + '/history', { headers: { Origin: EVIL } });
    assert((await r.json()).error, 'history origin asing ditolak');

    console.log('integration OK');
  } finally {
    child.kill('SIGTERM');
    fs.rmSync(dir, { recursive: true, force: true });
  }
})().catch(e => { console.error(e, e.cause, global.__out && global.__out()); process.exit(1); });
