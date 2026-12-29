# Agent Wallet (MetaMask-like)

Agent wallet signer (not a browser extension). Purpose: mint with agent wallet, no phone connect. for an agent-held EVM wallet. Connect/sign/mint from your own machine, no phone connect.

- `extension/` injected EIP-1193/EIP-6963 provider + popup (address, history)
- `signer-server.js` local signer on 127.0.0.1:8791. Transactions require a one-time approval file matching {origin,chainId,to,data,value,maxGas,maxFeePerGas,maxTotalFee}.
- `wc-signer.js` WalletConnect signer (pair URI in `$WALLET_APPROVAL_DIR/wc-uri.txt`, deleted after read; session needs `approve-wc.json`, never auto-approved)
- `sign.js` direct mint/tx: dry-run + simulate first; `--send` passes the same approval gate (`approve.json` origin `cli`)
- `proxy-relay.js` local proxy relay for headless Chromium
- `mirror.js` mirror an injected-only dapp to localhost

Setup: `npm ci` (lockfile pins exact versions), set `AGENT_WALLET_KEY_FILE` to your key file (never commit it), run signer-server, load extension unpacked.

## Tutorial (Bahasa Indonesia)
1. `npm ci`
2. Buat wallet agent baru, simpan key di file lokal (jangan commit).
3. Jalankan signer: `AGENT_WALLET_KEY_FILE=./evm.key node signer-server.js`
4. Chrome > Extensions > Developer mode > Load unpacked > pilih folder `extension/`.
5. Masukkan origin dapp ke allowlist (lihat Catatan keamanan), buka dapp, Connect Wallet > MetaMask. Sign login butuh file approval `approve-sign.json`.
6. Transaksi: simulasi dulu pakai `node sign.js --chain ink --to 0x... --data 0x...`. Kirim: buat `approve.json` `{origin:"cli",chainId,to,data,value,maxGas,maxFeePerGas,maxTotalFee,expiresAt}` (fee dalam wei), lalu tambah `--send`. Flag CLI saja bukan approval.

## Catatan keamanan
- Semua tanda tangan (personal_sign termasuk login, typed-data, Solana), transaksi, dan sesi WalletConnect butuh file approval sekali pakai di `~/.agent-wallet/approvals` (folder mode 0700, file wajib 0600 dan bukan symlink; atau `WALLET_APPROVAL_DIR` dengan aturan sama), terikat persis ke permintaan **dan origin peminta**, `expiresAt` maks 15 menit. Format ada di `gate.js`. Ini berlaku juga untuk CLI (`sign.js`, `solana-signer.js`, origin `cli`).
- Approval typed-data mengikat origin + chainId + verifyingContract + spender/operator + amounts + tokens + `typedHash` (hash seluruh isi termasuk definisi `types`; hitung: `node gate.js typed-hash '<json typed-data>'`). Typed-data tanpa `domain.chainId`/`verifyingContract` ditolak.
- Approval tx mengikat origin/chainId/to/data/value dan wajib `maxGas` + `maxFeePerGas` + `maxTotalFee` (wei; harga/total fee di atas cap ditolak; gate membuktikan gasLimit × cap ≤ maxTotalFee dan fee dikirim eksplisit sebesar min(harga jaringan, cap), bukan cap itu sendiri). Fungsi bahaya (approve/permit/transfer/multicall/dll dari `contract-check.js`, termasuk yang dibungkus multicall/aggregate sampai 8 lapis) butuh `allowDanger` berisi SEMUA selector bahaya (string atau array); multicall lebih dalam dari 8 lapis atau tidak bisa didecode penuh ditolak walau allowDanger lengkap.
- Approval yang tidak cocok tidak hangus; hanya approval yang lolos validasi yang diklaim sekali pakai.
- WalletConnect: origin proposer (metadata, pengakuan sepihak) dikanonisasi ke origin https saja (http/kredensial/path ditolak/dibuang), wajib masuk allowlist yang sama, sesi hanya dilayani di proses yang menyetujuinya dan terikat origin itu. Tetap hanya pairing URI dari dapp yang benar-benar kamu buka.
- Situs browser harus masuk allowlist origin: env `AGENT_WALLET_ALLOWED_ORIGINS=https://app.example` atau file `allowed-origins.txt` (0600) di folder approval (satu origin per baris). Tanpa itu signer menolak.
- Solana: connect + signMessage tersedia, sign butuh approval `approve-solana.json`.
- Cap nilai mutlak: value tx di atas `AGENT_WALLET_MAX_VALUE_WEI` (default 0.05 token native) ditolak walau approval cocok; approval tidak bisa menaikkan plafon ini, hanya operator yang restart signer dengan env berbeda.
- Signer menolak body request di atas 1 MB (HTTP 413).
- Popup extension: script eksternal `popup.js` (CSP Manifest V3 memblokir inline) + `host_permissions` ke signer. Origin popup `chrome-extension://<id>` harus ditambah ke allowlist agar alamat/riwayat terbaca; popup menampilkan origin itu bila ditolak.

## Mint status images (for Muse)
Status images available for chat, real time:
- assets/processing.gif when mint starts
- assets/mint-success.gif when mint succeeds, with the NFT image
- assets/gula.gif when mint fails, with error screenshot

## Browser limits
- Extension cannot install in Muse cloud browser; local signer 127.0.0.1 is blocked there.
- Main routes: WalletConnect pairing + direct contract call.
- Extension-only sites: use your own phone wallet; do not force agent wallet.
- Local Chromium on Muse machine: extension works, MetaMask detected.
- Cloud browser: extension cannot install.

- CORS: preflight POST dari origin allowlist dijawab dengan Allow-Methods POST + Allow-Private-Network (dapp https ke 127.0.0.1); origin di luar allowlist tidak dapat header CORS sama sekali. POST wajib `Content-Type: application/json`.
- Chain per origin: `wallet_switchEthereumChain` hanya mengubah chain origin itu, bukan global; tiap request memakai snapshot chain origin-nya.
- Target tx divalidasi: `to` wajib alamat non-zero (deploy tanpa `to` ditolak), data hex genap, `from` harus wallet agent, calldata ke alamat tanpa code ditolak.
- RPC `wallet_addEthereumChain` divalidasi: https publik saja (loopback/privat/userinfo/port non-443/query ditolak) dan RPC wajib menjawab `eth_chainId` yang cocok sebelum didaftarkan.
- Solana keypair 64 byte diverifikasi pasangan seed/public-nya; file tidak pasangan ditolak.
- Tes: `node test.js` (unit + integration signer dummy di localhost, tanpa jaringan luar).
