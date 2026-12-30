// Local signer for extension. All signatures/tx gated by one-time approval
// files bound to the exact request (see gate.js). Browser origins must be in
// the allowlist (AGENT_WALLET_ALLOWED_ORIGINS or allowed-origins.txt).
// Chain state is PER ORIGIN (validate.ChainStore) and snapshotted per
// request: one dapp switching chain can never change the network another
// origin's request signs or sends on.
const http = require('http'), fs = require('fs'), crypto = require('crypto');
const { ethers } = require('ethers');
const gate = require('./gate');
const validate = require('./validate');
const RPCS = { 57073: 'https://rpc-gel.inkonchain.com', 8453: 'https://mainnet.base.org', 1: 'https://ethereum-rpc.publicnode.com', 56: 'https://bsc-dataseed.bnbchain.org', 763373: 'https://rpc-gel-sepolia.inkonchain.com' };
for (const url of Object.values(RPCS)) validate.validateRpcUrl(url);
const READONLY = new Set(['eth_call', 'eth_estimateGas', 'eth_gasPrice', 'eth_maxPriorityFeePerGas', 'eth_feeHistory', 'eth_getBalance', 'eth_getCode', 'eth_getStorageAt', 'eth_getTransactionCount', 'eth_getTransactionByHash', 'eth_getTransactionReceipt', 'eth_getBlockByNumber', 'eth_getBlockByHash', 'eth_blockNumber', 'eth_getLogs', 'eth_syncing']);
const chains = new validate.ChainStore(57073, RPCS);
const history = [];
const MAX_BODY = 1024 * 1024; // 1 MB hard cap: oversized bodies are rejected, not buffered
const key = fs.readFileSync(process.env.AGENT_WALLET_KEY_FILE || './evm.key', 'utf8').trim();
const base = new ethers.Wallet(key);
console.log('signer', base.address);

// --- Solana (ed25519, keypair JSON array via AGENT_SOLANA_KEY_FILE) ---
// Public half is derived from the seed and must match the file
// (validate.parseSolanaKeypair); a mismatched file is rejected, and an
// AGENT_SOLANA_ADDRESS that disagrees with the key is rejected too.
let solanaCache = null;
function solanaKey() {
  if (!solanaCache) {
    const kp = JSON.parse(fs.readFileSync(process.env.AGENT_SOLANA_KEY_FILE || './solana-keypair.json', 'utf8'));
    solanaCache = validate.parseSolanaKeypair(kp);
    const envAddr = process.env.AGENT_SOLANA_ADDRESS;
    if (envAddr && envAddr !== solanaCache.address)
      throw new Error('STOP AGENT_SOLANA_ADDRESS tidak cocok dengan keypair');
  }
  return solanaCache;
}

async function checkedProvider(chainId) {
  const provider = new ethers.JsonRpcProvider(RPCS[chainId], chainId);
  const net = await provider.getNetwork();
  if (Number(net.chainId) !== chainId)
    throw new Error('STOP RPC menjawab chain ' + net.chainId + ', diminta ' + chainId);
  return provider;
}

http.createServer(async (req, res) => {
  const relayOrigin = req.headers['x-agent-wallet-origin'];
  const origin = relayOrigin || req.headers.origin;
  const allowed = !!origin && gate.originOk(origin);
  const cors = validate.corsHeaders(origin, allowed, req.headers);
  if (cors) for (const [k, v] of Object.entries(cors)) res.setHeader(k, v);
  // CORS preflight (incl. Private Network Access for https dapp -> loopback).
  // A non-allowlisted origin gets no CORS headers at all, so the browser
  // blocks its POST before any signing code runs.
  if (req.method === 'OPTIONS') {
    if (origin && !allowed) { res.writeHead(403); res.end('{}'); return; }
    res.writeHead(204); res.end(); return;
  }
  const chunks = []; let size = 0, tooBig = false;
  req.on('data', c => { size += c.length; if (size > MAX_BODY) { tooBig = true; chunks.length = 0; return; } chunks.push(c); });
  req.on('end', async () => {
    const send = o => { if (!res.headersSent) res.setHeader('Content-Type', 'application/json'); res.end(JSON.stringify(o)); };
    try {
      if (tooBig) { res.writeHead(413); send({ error: { code: 413, message: 'STOP body melebihi batas 1 MB' } }); return; }
      if (!/^(127\.0\.0\.1|localhost)(:\d+)?$/.test(req.headers.host || '')) throw new Error('STOP host tidak dikenal');
      if (!gate.originOk(origin)) throw new Error('STOP origin tidak di allowlist: ' + origin);
      const b = Buffer.concat(chunks).toString('utf8');
      const isJson = /^application\/json\b/.test(req.headers['content-type'] || '');
      if (req.url === '/history' || req.url === '/pending' || req.url === '/solana-address') {
        if (req.method !== 'GET') throw new Error('STOP method HTTP harus GET untuk ' + req.url);
        if (req.url === '/history') { send({ result: history }); return; }
        if (req.url === '/pending') { send({ result: [] }); return; }
        send({ address: solanaKey().address }); return;
      }
      if (req.method !== 'POST') throw new Error('STOP method HTTP harus POST');
      // Forcing application/json forces a CORS preflight from browsers:
      // a "simple request" (text/plain) can never reach signing code.
      if (!isJson) { res.writeHead(415); send({ error: { code: 415, message: 'STOP Content-Type wajib application/json' } }); return; }
      if (req.url === '/solana-sign') {
        const msg = validate.validateSolanaMessage(JSON.parse(b).message);
        gate.checkSolana(msg, origin || 'local');
        send({ signature: Array.from(crypto.sign(null, msg, solanaKey().key)) }); return;
      }
      const body = JSON.parse(b);
      const method = body.method, params = body.params == null ? [] : body.params;
      if (typeof method !== 'string' || !Array.isArray(params)) throw new Error('STOP body RPC wajib {method, params[]}');
      console.log(method); // never log params: they can carry signatures/permits
      const chainId = chains.get(origin); // snapshot for THIS request/origin
      let result;
      if (method === 'eth_requestAccounts' || method === 'eth_accounts') result = [base.address];
      else if (method === 'eth_chainId') result = '0x' + chainId.toString(16);
      else if (method === 'net_version') result = String(chainId);
      else if (method === 'wallet_switchEthereumChain') {
        const id = parseInt(params[0] && params[0].chainId, 16);
        chains.set(origin, id); result = null; // only this origin switches
      }
      else if (method === 'wallet_addEthereumChain') { // add-only, never replace a known RPC
        const { id, url } = validate.validateChainParams(params[0]);
        if (!RPCS[id]) {
          await validate.verifyRpcChainId(url, id); // RPC must answer for this chain
          RPCS[id] = url;
        }
        result = null;
      }
      else if (method === 'wallet_requestPermissions' || method === 'wallet_getPermissions') result = [{ parentCapability: 'eth_accounts', caveats: [{ type: 'restrictReturnedAccounts', value: [base.address] }] }];
      else if (method === 'personal_sign') {
        const bytes = ethers.getBytes(params[0]);
        if (params[1] && String(params[1]).toLowerCase() !== base.address.toLowerCase())
          throw new Error('STOP personal_sign untuk alamat lain ditolak');
        gate.checkSign(bytes, origin || 'local');
        result = await base.signMessage(bytes);
      }
      else if (method === 'eth_signTypedData_v4') {
        if (params[0] && String(params[0]).toLowerCase() !== base.address.toLowerCase())
          throw new Error('STOP typed-data untuk alamat lain ditolak');
        const t = typeof params[1] === 'string' ? JSON.parse(params[1]) : params[1];
        gate.checkTyped(t, chainId, origin || 'local');
        delete t.types.EIP712Domain;
        result = await base.signTypedData(t.domain, t.types, t.message);
      }
      else if (method === 'eth_sendTransaction') {
        const norm = validate.validateTx(params[0], { from: base.address });
        const tx = { ...params[0], to: norm.to, data: norm.data, value: norm.value };
        const provider = await checkedProvider(chainId);
        const wallet = base.connect(provider);
        validate.assertContractTarget(await provider.getCode(tx.to), tx.data);
        await provider.call({ from: base.address, to: tx.to, data: tx.data, value: tx.value }); // simulate before claiming approval
        const est = await provider.estimateGas({ from: base.address, to: tx.to, data: tx.data, value: tx.value });
        const gasLimit = tx.gas != null ? BigInt(tx.gas) : (tx.gasLimit != null ? BigInt(tx.gasLimit) : est * 12n / 10n);
        const fee = await provider.getFeeData();
        const netFee = fee.maxFeePerGas || fee.gasPrice || 0n;
        const g = gate.checkTx({ ...tx, gas: gasLimit, maxFeePerGas: netFee }, chainId, origin || 'local'); // maxGas + fee caps
        // Explicit fee = gate feePerGas = min(network, approval cap), and
        // gate already proved gasLimit x cap <= maxTotalFee: neither a fee
        // spike / lying RPC nor the cap itself can exceed maxTotalFee.
        const feeFields = fee.maxFeePerGas
          ? { maxFeePerGas: g.feePerGas, maxPriorityFeePerGas: (fee.maxPriorityFeePerGas || 0n) > g.feePerGas ? g.feePerGas : (fee.maxPriorityFeePerGas || 0n) }
          : { gasPrice: g.feePerGas };
        const sent = await wallet.sendTransaction({ to: tx.to, data: tx.data, value: tx.value, gasLimit: g.gasLimit, ...feeFields });
        console.log('tx', sent.hash);
        history.unshift({ time: new Date().toISOString(), chainId, to: tx.to, value: tx.value.toString(), hash: sent.hash });
        result = sent.hash;
      }
      else if (READONLY.has(method)) {
        const provider = await checkedProvider(chainId);
        result = await provider.send(method, params);
      }
      else throw new Error('STOP method tidak diizinkan: ' + method);
      send({ result });
    } catch (e) { console.log('ERR', e.message); send({ error: { code: 4001, message: e.message } }); }
  });
}).listen(Number(process.env.AGENT_WALLET_PORT || 8791), '127.0.0.1', () => console.log('listening', process.env.AGENT_WALLET_PORT || 8791));
