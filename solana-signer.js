// Solana signMessage signer. Key file: JSON array (solana-keygen) via AGENT_SOLANA_KEY_FILE.
// Same gate as the server: one-time approve-solana.json
// {origin:'cli',messageHash:sha256hex,expiresAt} (see gate.js).
const fs=require('fs'),crypto=require('crypto');
const gate=require('./gate');
const kp=JSON.parse(fs.readFileSync(process.env.AGENT_SOLANA_KEY_FILE||'./solana-keypair.json','utf8'));
const secret=Buffer.from(kp.slice(0,32));
// ed25519 sign via node crypto (PKCS8 wrap)
const der=Buffer.concat([Buffer.from('302e020100300506032b657004220420','hex'),secret]);
const key=crypto.createPrivateKey({key:der,format:'der',type:'pkcs8'});
const msg=Buffer.from(process.argv[2]||'hello');
gate.checkSolana(msg,'cli');
console.log('signature',crypto.sign(null,msg,key).toString('hex'));
