// Local signer for extension. All signatures/tx gated by one-time approval
// files bound to the exact request (see gate.js). Browser origins must be in
// the allowlist (AGENT_WALLET_ALLOWED_ORIGINS or allowed-origins.txt).
const http = require('http'), fs = require('fs'), crypto = require('crypto');
const { ethers } = require('ethers');
const gate = require('./gate');
const RPCS = { 57073: 'https://rpc-gel.inkonchain.com', 8453: 'https://mainnet.base.org', 1: 'https://ethereum-rpc.publicnode.com', 56: 'https://bsc-dataseed.bnbchain.org', 763373: 'https://rpc-gel-sepolia.inkonchain.com' };
const READONLY = new Set(['eth_call', 'eth_estimateGas', 'eth_gasPrice', 'eth_maxPriorityFeePerGas', 'eth_feeHistory', 'eth_getBalance', 'eth_getCode', 'eth_getStorageAt', 'eth_getTransactionCount', 'eth_getTransactionByHash', 'eth_getTransactionReceipt', 'eth_getBlockByNumber', 'eth_getBlockByHash', 'eth_blockNumber', 'eth_getLogs', 'eth_syncing']);
let chainId = 57073; const history = [];
const MAX_BODY = 1024 * 1024; // 1 MB hard cap: oversized bodies are rejected, not buffered
const key = fs.readFileSync(process.env.AGENT_WALLET_KEY_FILE || './evm.key', 'utf8').trim();
const base = new ethers.Wallet(key);
console.log('signer', base.address);

// --- Solana (ed25519, keypair JSON array via AGENT_SOLANA_KEY_FILE) ---
const B58 = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
function b58(buf) { let n = BigInt('0x' + (buf.toString('hex') || '0')), s = ''; while (n > 0n) { s = B58[Number(n % 58n)] + s; n /= 58n; } for (const b of buf) { if (b) break; s = '1' + s; } return s; }
function solanaKey() {
  const kp = JSON.parse(fs.readFileSync(process.env.AGENT_SOLANA_KEY_FILE || './solana-keypair.json', 'utf8'));
  const der = Buffer.concat([Buffer.from('302e020100300506032b657004220420', 'hex'), Buffer.from(kp.slice(0, 32))]);
  return { key: crypto.createPrivateKey({ key: der, format: 'der', type: 'pkcs8' }), address: b58(Buffer.from(kp.slice(32, 64))) };
}

http.createServer(async (req, res) => {
  const origin = req.headers.origin;
  if (origin && gate.originOk(origin)) res.setHeader('Access-Control-Allow-Origin', origin);
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  if (req.method === 'OPTIONS') { res.end('{}'); return; }
  const chunks = []; let size = 0, tooBig = false;
  req.on('data', c => { size += c.length; if (size > MAX_BODY) { tooBig = true; chunks.length = 0; return; } chunks.push(c); });
  req.on('end', async () => {
    if (tooBig) { res.writeHead(413, { 'Content-Type': 'application/json' }); res.end(JSON.stringify({ error: { code: 413, message: 'STOP body melebihi batas 1 MB' } })); return; }
    const b = Buffer.concat(chunks).toString('utf8');
    const send = o => { res.setHeader('Content-Type', 'application/json'); res.end(JSON.stringify(o)); };
    try {
      if (!/^(127\.0\.0\.1|localhost)(:\d+)?$/.test(req.headers.host || '')) throw new Error('STOP host tidak dikenal');
      if (!gate.originOk(origin)) throw new Error('STOP origin tidak di allowlist: ' + origin);
      if (req.url === '/history') { send({ result: history }); return; }
      if (req.url === '/pending') { send({ result: [] }); return; }
      if (req.url === '/solana-address') { send({ address: process.env.AGENT_SOLANA_ADDRESS || solanaKey().address }); return; }
      if (req.url === '/solana-sign') {
        const msg = Buffer.from(JSON.parse(b).message || []);
        gate.checkSolana(msg, origin || 'local');
        send({ signature: Array.from(crypto.sign(null, msg, solanaKey().key)) }); return;
      }
      const { method, params } = JSON.parse(b); console.log(method, JSON.stringify(params).slice(0, 300));
      const provider = new ethers.JsonRpcProvider(RPCS[chainId], chainId);
      const wallet = base.connect(provider); let result;
      if (method === 'eth_requestAccounts' || method === 'eth_accounts') result = [base.address];
      else if (method === 'eth_chainId') result = '0x' + chainId.toString(16);
      else if (method === 'net_version') result = String(chainId);
      else if (method === 'wallet_switchEthereumChain') { const id = parseInt(params[0].chainId, 16); if (!RPCS[id]) throw new Error('chain tidak didukung'); chainId = id; result = null; }
      else if (method === 'wallet_addEthereumChain') { // add-only, never replace a known RPC
        const c = params[0], id = parseInt(c.chainId, 16), url = c.rpcUrls && c.rpcUrls[0];
        if (!RPCS[id] && url && url.startsWith('https://')) RPCS[id] = url;
        result = null;
      }
      else if (method === 'wallet_requestPermissions' || method === 'wallet_getPermissions') result = [{ parentCapability: 'eth_accounts', caveats: [{ type: 'restrictReturnedAccounts', value: [base.address] }] }];
      else if (method === 'personal_sign') { const bytes = ethers.getBytes(params[0]); gate.checkSign(bytes, origin || 'local'); result = await wallet.signMessage(bytes); }
      else if (method === 'eth_signTypedData_v4') { const t = JSON.parse(params[1]); gate.checkTyped(t, chainId, origin || 'local'); delete t.types.EIP712Domain; result = await wallet.signTypedData(t.domain, t.types, t.message); }
      else if (method === 'eth_sendTransaction') {
        const tx = params[0]; const value = BigInt(tx.value || '0x0');
        await provider.call({ from: base.address, to: tx.to, data: tx.data, value }); // simulate before claiming approval
        const est = await provider.estimateGas({ from: base.address, to: tx.to, data: tx.data, value });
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
        const sent = await wallet.sendTransaction({ to: tx.to, data: tx.data, value, gasLimit: g.gasLimit, ...feeFields }); console.log('tx', sent.hash);
        history.unshift({ time: new Date().toISOString(), chainId, to: tx.to, value: value.toString(), hash: sent.hash }); result = sent.hash;
      }
      else if (READONLY.has(method)) result = await provider.send(method, params);
      else throw new Error('STOP method tidak diizinkan: ' + method);
      send({ result });
    } catch (e) { console.log('ERR', e.message); send({ error: { code: 4001, message: e.message } }); }
  });
}).listen(Number(process.env.AGENT_WALLET_PORT || 8791), '127.0.0.1', () => console.log('listening', process.env.AGENT_WALLET_PORT || 8791));
