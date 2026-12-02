# QoL v0.3.9 follow-up testing inventory

Runtime SHA-256: `41dbbdbc814f9ac65d61473c060114f3d4ba6374b51a72fd47bd0d2c6a395ed4`. Baseline: `74ff7bec6223c9b80f66602187856a26c7c1cc0f84964a2841e8db89537132c1`.

250 feature entries, 817 settings, 415 JavaScript modules, 463 runtime files, 64 explicit regression plans. Previous inventory snapshots are preserved. The generator output is supplemented by previous and new explicit case records in coverage-audit.json; preserve those records when regenerating.

## Reproduce isolated tests

From this directory, supply the extracted full runtime path:

- `node dec1-contracts.test.cjs <runtime>` — 39 assertions
- `node followup-contracts.test.cjs <runtime>` — 21 assertions
- `python followup-browser-fixtures.py <runtime>` — 38 assertions, requires external Playwright/Chromium

No production network, runtime test hooks, or mandatory runtime dependencies. The repository contract metadata is historical. Live browser/device verification remains outstanding.
