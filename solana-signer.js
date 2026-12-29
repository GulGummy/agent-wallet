// Solana signMessage signer. Key file: JSON array (solana-keygen) via AGENT_SOLANA_KEY_FILE.
// Same gate as the server: one-time approve-solana.json
// {origin:'cli',messageHash:sha256hex,expiresAt} (see gate.js).
const fs=require('fs'),crypto=require('crypto');
const gate=require('./gate');
const validate=require('./validate');
const kp=JSON.parse(fs.readFileSync(process.env.AGENT_SOLANA_KEY_FILE||'./solana-keypair.json','utf8'));
// 64-byte keypair, public half derived from seed and must match the file
const {key,address}=validate.parseSolanaKeypair(kp);
console.log('solana',address);
const msg=Buffer.from(process.argv[2]||'hello');
gate.checkSolana(msg,'cli');
console.log('signature',crypto.sign(null,msg,key).toString('hex'));
