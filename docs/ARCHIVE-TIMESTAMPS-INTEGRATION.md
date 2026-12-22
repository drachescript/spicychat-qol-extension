# v0.3.33 integration notes

Source baseline: `drachescript/spicychat-qol-extension` main commit `b0a77171da98eba5ccc036ecedb43de3527f0b5f` (v0.3.32). The modified `background/features/background-discovery.js` was independently compared with the previous packaged file and found identical to current main before modification. Apply only to that baseline or merge changes manually if it has advanced.

The only runtime change is the optional `archiveTimestamps` supplemental projection on already verified, public For You candidates. No new endpoint, user-visible date labels, server feature assumptions, cache scope, or candidate-pool selection is added.

Recommended changelog entry under the standard `## 0.3.33` heading:

- Prepared Archive timestamp metadata integration for verified public recommendation candidates. Optional `archive-entity-timestamps-v1` fields require live manifest capability advertisement and per-field source/observation evidence; unsupported responses leave existing native dates and discovery unchanged. Incomplete attachment coverage is treated as a lower bound. Archive timestamp endpoints and date-based pools are pending deployment and live validation.

The runtime source does not directly modify the `CHANGELOG.md` file, to avoid overwriting the newer v0.3.32 changelog with an older upload. Group/Lorebook and visible date UX remain pending native and Archive schema verification.
