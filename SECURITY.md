# Security
- Use a burner wallet with small balance only. Never your main wallet.
- Key stays in a local file, never commit/share it.
- Signer listens on 127.0.0.1 only. Browser origins must be allowlisted
  (`AGENT_WALLET_ALLOWED_ORIGINS` or `allowed-origins.txt`); every signature
  and transaction needs a one-time approval file bound to the exact request
  and the requesting origin (typed-data: chain, verifyingContract, spender,
  amounts, tokens, full-message hash; tx: to/data/value plus a maxGas cap;
  signatures: message hash) with a 15-minute expiry. WalletConnect sessions
  are never auto-approved. See `gate.js` for formats. This applies to the
  extension, WalletConnect, and the local CLIs (origin `cli`).
- Review every signature request. Typed-data signatures can authorize token permits.
