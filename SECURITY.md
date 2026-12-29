# Security
- Use a burner wallet with small balance only. Never your main wallet.
- Key stays in a local file, never commit/share it.
- Signer listens on 127.0.0.1 only. Any site you open can request a message signature; transactions require a one-time approval file matching {to,data,value}.
- Review every signature request. Typed-data signatures can authorize token permits.
