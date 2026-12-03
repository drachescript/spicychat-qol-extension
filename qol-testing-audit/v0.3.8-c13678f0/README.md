# QoL v0.3.8 performance development inventory

Generated from the complete 463-file Chrome runtime build, not a complete repository checkout. See `build-identity.json` for exact baseline/build SHA-256 and per-file hashes. This directory is a new snapshot; keep the prior root inventory and `current/` directory intact.

Regenerate static inventories with `node generate-inventory.cjs <runtime> <output>` then run `python build-audit.py <runtime>` from a copy of this directory. Run focused offline checks with `node performance-contracts.test.cjs <runtime>`. No production network or testing dependencies. New browser cases are planned, not measured passes. The previous repository contracts are retained; gaps and legacy suite remain open.
