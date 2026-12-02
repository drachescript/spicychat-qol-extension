# QoL v0.3.9 Group Chat and Account & Sync inventory

Chrome SHA-256: `2e19934d5f7bb897253231191894674ca480f18bd958253b71f5c03f5dcfd379`. Firefox SHA-256: `c950bdbb1d43496d4484a00f096ae64641117a52fb5804c3192fe96d99d22c66`. Baseline: `fd69f0482ff105eee404bc1930d9c54e4257c6204842e309262d973b0140017d`. Nine changed runtime files relative to the compatibility package (includes the small-account follow-up). 463 Chrome files, 465 Firefox files. 80 regression plans. Historical inventory directories remain unchanged.

Run `node group-sync-contracts.test.cjs /path/to/runtime`: 51 isolated assertions passed. Previous compatibility, diagnostic, follow-up and readable-research suites: 197 assertions passed. Real Firefox, live native Group Chat history API authorship, original sync-token rejection, and overnight throughput remain unverified. Group speaker evidence is based on exact mounted message IDs, not guessed native API fields. No private saved HTML, credentials, actual conversation data or production requests are included in this inventory.

Regenerate with `node generate-inventory.cjs /path/to/runtime /path/to/this/inventory` and `python build-audit.py /path/to/runtime`. The supplemental case list preserves earlier test plans. Build identity binds this snapshot to the exact distributed archives.
