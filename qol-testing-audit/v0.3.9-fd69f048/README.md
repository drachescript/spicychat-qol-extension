# QoL v0.3.9 compatibility inventory

Chrome SHA-256: `fd69f0482ff105eee404bc1930d9c54e4257c6204842e309262d973b0140017d`. Baseline `c10cc119302319f9b2c97eaae780eca4bb255dc69ddd743bf781454ab301bb54`. Firefox SHA-256: `312c8e0b076bb6707c0e806c0211b7ce1f54dad017fc3ff5de173c439ff4c611`. 15 changed runtime files, 463 Chrome files, 465 Firefox files, 74 regression plans. Previous inventory directories are not replaced.

Run `node compatibility-contracts.test.cjs /path/to/runtime` for 44 isolated checks. Prior suites: 39 + 21 + 93 passed. Browser fixture `bridge-png-browser.test.py` is included for future testing; current environment blocked navigation even with a synthetic route. Actual Gecko and native React imports remain unverified. No live network traffic or native mutations were used.
