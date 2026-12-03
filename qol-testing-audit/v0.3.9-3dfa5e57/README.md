# QoL v0.3.9 Persona compatibility inventory

Chrome SHA-256: `3dfa5e57b98c8bfc6daed9e1e9471c8b94a3e305f5e126827385028d5b0a57bf`. Firefox SHA-256: `8bb7a6357cf30af8280fcb847a4e2a0320926d99bc691763e3ddec4dbac21046`. Baseline: `2e19934d5f7bb897253231191894674ca480f18bd958253b71f5c03f5dcfd379`. Eleven runtime files changed. 463 Chrome files and 465 Firefox files.

All five retained isolated suites passed 248 assertions. The new isolated Chromium picker and popup fixture passed 27 checks; the history bridge and fallback suite passed 17 contract checks. Native site selection, Firefox and Android remain unverified. CSS sorting preserves native DOM and keyboard order. No private capture content or production requests are included. The all-model HTML was not received. Group API speaker mapping remains unverified.

Run `python persona-picker-browser.test.py /path/to/runtime` and `node persona-history-contracts.test.cjs /path/to/runtime` with Chromium and Playwright installed in the external testing environment. Regenerate using `node generate-inventory.cjs /path/to/runtime /path/to/inventory` and `python build-audit.py /path/to/runtime`. Earlier audit snapshots remain intact.
