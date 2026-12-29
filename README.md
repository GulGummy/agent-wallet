# Agent Wallet (MetaMask-like)

Wallet extension + local signer for an agent-held EVM wallet. Connect/sign/mint from your own machine, no phone connect.

- `extension/` injected EIP-1193/EIP-6963 provider + popup (address, history)
- `signer-server.js` local signer on 127.0.0.1:8791. Transactions require a one-time approval file matching {to,data,value}; value defaults to 0.
- `wc-signer.js` WalletConnect signer (pair URI in /tmp/wallet-direct/wc-uri.txt)
- `sign.js` direct mint/tx: dry-run + simulate first, sends only with --send --approved
- `proxy-relay.js` local proxy relay for headless Chromium
- `mirror.js` mirror an injected-only dapp to localhost

Setup: `npm i ethers @walletconnect/sign-client global-agent`, set `AGENT_WALLET_KEY_FILE` to your key file (never commit it), run signer-server, load extension unpacked.
