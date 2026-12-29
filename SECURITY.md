# Security
- Use a dedicated agent wallet with small balance only. Never your main wallet.
- Key stays in a local file, never commit/share it.
- Signer listens on 127.0.0.1 only. Browser origins must be allowlisted
  (`AGENT_WALLET_ALLOWED_ORIGINS` or `allowed-origins.txt`); every signature
  and transaction needs a one-time approval file bound to the exact request
  and the requesting origin (typed-data: chain, verifyingContract, spender,
  amounts, tokens, full-message hash incl. type definitions; tx:
  to/data/value plus maxGas, maxFeePerGas and maxTotalFee caps, and
  allowDanger listing every dangerous selector incl. multicall-wrapped
  ones (peeked 8 layers deep; deeper/undecodable batches are rejected
  outright); tx fee is sent at min(network price, cap) after proving
  gasLimit x cap <= maxTotalFee;
  signatures: message hash) with a 15-minute expiry. WalletConnect sessions
  are never auto-approved: proposer origin is canonicalized to https
  origin only, must be allowlisted, and requests are served only for
  sessions approved in the current process bound to that origin. Approvals live in ~/.agent-wallet/approvals
  (0700 dir, 0600 files, symlinks rejected). See `gate.js` for formats. This applies to the
  extension, WalletConnect, and the local CLIs (origin `cli`).
- Absolute value cap: tx value above AGENT_WALLET_MAX_VALUE_WEI (default
  0.05 native token) is rejected even with a matching approval.
- Signer rejects request bodies over 1 MB (HTTP 413).
- Review every signature request. Typed-data signatures can authorize token permits.
- CORS preflight (POST + Private Network Access) is answered only for
  allowlisted origins; POST requires application/json. Chain selection is
  per-origin, snapshotted per request. Tx targets are validated (non-zero
  `to`, no deployments, even hex calldata, `from` must be the agent wallet,
  calldata to a codeless address rejected). Added RPCs must be public https
  and prove their eth_chainId before registration. Solana keypairs are
  verified seed/public-key pairs. `node test.js` runs unit + localhost
  integration tests with dummy keys.
