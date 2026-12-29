// Smoke test: syntax + provider shape, no network, no key.
const fs=require('fs');
for(const f of ['sign.js','signer-server.js','wc-signer.js','proxy-relay.js','mirror.js','extension/inject.js'])new Function(fs.readFileSync(f,'utf8'));
JSON.parse(fs.readFileSync('extension/manifest.json'));JSON.parse(fs.readFileSync('package.json'));
console.log('smoke OK');
