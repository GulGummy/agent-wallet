# Agent Wallet (MetaMask-like)

Wallet extension + local signer for an agent-held EVM wallet. Connect/sign/mint from your own machine, no phone connect.

- `extension/` injected EIP-1193/EIP-6963 provider + popup (address, history)
- `signer-server.js` local signer on 127.0.0.1:8791. Transactions require a one-time approval file matching {to,data,value}; value defaults to 0.
- `wc-signer.js` WalletConnect signer (pair URI in /tmp/wallet-direct/wc-uri.txt)
- `sign.js` direct mint/tx: dry-run + simulate first, sends only with --send --approved
- `proxy-relay.js` local proxy relay for headless Chromium
- `mirror.js` mirror an injected-only dapp to localhost

Setup: `npm i ethers @walletconnect/sign-client global-agent`, set `AGENT_WALLET_KEY_FILE` to your key file (never commit it), run signer-server, load extension unpacked.

## Tutorial (Bahasa Indonesia)
1. `npm install`
2. Buat wallet burner baru, simpan key di file lokal (jangan commit).
3. Jalankan signer: `AGENT_WALLET_KEY_FILE=./evm.key node signer-server.js`
4. Chrome > Extensions > Developer mode > Load unpacked > pilih folder `extension/`.
5. Buka dapp, Connect Wallet > MetaMask. Sign login gratis.
6. Transaksi: simulasi dulu pakai `node sign.js --chain ink --to 0x... --data 0x...`, kirim hanya setelah approve: tambah `--send --approved`.

## Catatan keamanan
- Semua tanda tangan (personal_sign termasuk login, typed-data, Solana) dan transaksi butuh file approval sekali pakai di `/tmp/wallet-direct` (atau `WALLET_APPROVAL_DIR`), terikat persis ke permintaan, `expiresAt` maks 15 menit. Format ada di `gate.js`.
- Approval typed-data mengikat chainId + spender (termasuk Permit2); approval tx mengikat chainId/to/data/value, fungsi bahaya (approve/permit/dll dari `contract-check.js`) butuh `allowDanger: "<selector>"`.
- Situs browser harus masuk allowlist origin: env `AGENT_WALLET_ALLOWED_ORIGINS=https://app.example` atau file `allowed-origins.txt` di folder approval (satu origin per baris). Tanpa itu signer menolak.
- Solana: connect + signMessage tersedia, sign butuh approval `approve-solana.json`.
