# QoL v0.3.9 readable Research copy inventory

Runtime SHA-256: `769c414b97d4e8861ba77eb64d9c7f4ca3317c4ccabd3c817c91964fa6b2bc1d`. Baseline: `41dbbdbc814f9ac65d61473c060114f3d4ba6374b51a72fd47bd0d2c6a395ed4`. 463 runtime files, 415 JS, 250 feature entries, 817 generic settings plus one independently stored provider preference, 69 regression plans. Previous inventories remain unchanged.

Run `node readable-research.test.cjs /path/to/unpacked-runtime` for 93 isolated assertions. Earlier December 1 and follow-up contract suites still pass (39 + 21). The new provider preference is documented separately in provider-preferences.json. The generated coverage inventory preserves earlier explicit cases; preserve them and the new cases if regenerating.

No production repository was contacted by these tests. Live authorization, actual upload timing, browser and Android verification remain outstanding.
