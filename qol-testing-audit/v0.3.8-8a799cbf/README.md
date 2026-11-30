# QoL v0.3.8 performance follow-up inventory

Static inventory of the exact 463-file Chrome build, not a complete repository checkout. Keep previous snapshots intact. `build-identity.json` identifies the exact input and output ZIP and every runtime file hash.

Regenerate static inventory with `node generate-inventory.cjs <runtime> <output>` and `python build-audit.py <runtime>` from a copy of this directory. Run both `node performance-contracts.test.cjs <runtime>` and `node followup-contracts.test.cjs <runtime>`. Offline synthetic VM fixtures, no real network or browser performance claim. Test runner remains external to QoL.
