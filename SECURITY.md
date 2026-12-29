# Security
- Use a burner wallet with small balance only. Never your main wallet.
- Key stays in a local file, never commit/share it.
- Signer listens on 127.0.0.1 only. Browser origins must be allowlisted
  (`AGENT_WALLET_ALLOWED_ORIGINS` or `allowed-origins.txt`); every signature
  and transaction needs a one-time approval file bound to the exact request
  (chain, spender, message hash, to/data/value) with a 15-minute expiry.
  See `gate.js` for formats. This applies to extension and WalletConnect.
- Review every signature request. Typed-data signatures can authorize token permits.
