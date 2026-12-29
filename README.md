# Agent Wallet (MetaMask-like)

Wallet extension + local signer for an agent-held EVM wallet. Connect/sign/mint from your own machine, no phone connect.

- `extension/` injected EIP-1193/EIP-6963 provider + popup (address, history)
- `signer-server.js` local signer on 127.0.0.1:8791. Transactions require a one-time approval file matching {origin,chainId,to,data,value,maxGas,maxFeePerGas,maxTotalFee}.
- `wc-signer.js` WalletConnect signer (pair URI in `$WALLET_APPROVAL_DIR/wc-uri.txt`, deleted after read; session needs `approve-wc.json`, never auto-approved)
- `sign.js` direct mint/tx: dry-run + simulate first; `--send` passes the same approval gate (`approve.json` origin `cli`)
- `proxy-relay.js` local proxy relay for headless Chromium
- `mirror.js` mirror an injected-only dapp to localhost

Setup: `npm i ethers @walletconnect/sign-client global-agent`, set `AGENT_WALLET_KEY_FILE` to your key file (never commit it), run signer-server, load extension unpacked.

## Tutorial (Bahasa Indonesia)
1. `npm install`
2. Buat wallet burner baru, simpan key di file lokal (jangan commit).
3. Jalankan signer: `AGENT_WALLET_KEY_FILE=./evm.key node signer-server.js`
4. Chrome > Extensions > Developer mode > Load unpacked > pilih folder `extension/`.
5. Masukkan origin dapp ke allowlist (lihat Catatan keamanan), buka dapp, Connect Wallet > MetaMask. Sign login butuh file approval `approve-sign.json`.
6. Transaksi: simulasi dulu pakai `node sign.js --chain ink --to 0x... --data 0x...`. Kirim: buat `approve.json` `{origin:"cli",chainId,to,data,value,maxGas,maxFeePerGas,maxTotalFee,expiresAt}` (fee dalam wei), lalu tambah `--send`. Flag CLI saja bukan approval.

## Catatan keamanan
- Semua tanda tangan (personal_sign termasuk login, typed-data, Solana), transaksi, dan sesi WalletConnect butuh file approval sekali pakai di `~/.agent-wallet/approvals` (folder mode 0700, file wajib 0600 dan bukan symlink; atau `WALLET_APPROVAL_DIR` dengan aturan sama), terikat persis ke permintaan **dan origin peminta**, `expiresAt` maks 15 menit. Format ada di `gate.js`. Ini berlaku juga untuk CLI (`sign.js`, `solana-signer.js`, origin `cli`).
- Approval typed-data mengikat origin + chainId + verifyingContract + spender/operator + amounts + tokens + `typedHash` (hash seluruh isi termasuk definisi `types`; hitung: `node gate.js typed-hash '<json typed-data>'`). Typed-data tanpa `domain.chainId`/`verifyingContract` ditolak.
- Approval tx mengikat origin/chainId/to/data/value dan wajib `maxGas` + `maxFeePerGas` + `maxTotalFee` (wei; harga/total fee di atas cap ditolak, fee dikirim eksplisit sebesar cap). Fungsi bahaya (approve/permit/transfer/multicall/dll dari `contract-check.js`, termasuk yang dibungkus multicall/aggregate) butuh `allowDanger` berisi SEMUA selector bahaya (string atau array).
- Approval yang tidak cocok tidak hangus; hanya approval yang lolos validasi yang diklaim sekali pakai.
- Situs browser harus masuk allowlist origin: env `AGENT_WALLET_ALLOWED_ORIGINS=https://app.example` atau file `allowed-origins.txt` (0600) di folder approval (satu origin per baris). Tanpa itu signer menolak.
- Solana: connect + signMessage tersedia, sign butuh approval `approve-solana.json`.
