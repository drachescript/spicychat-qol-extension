# Shared Lorebook context compatibility fixtures

Canonical source: https://github.com/drachescript/spicychat-archive/blob/f9249d7677624db6244f0a24c67d02813a9c5328/data/lorebook-context-fixtures.json

Contract: spicychat-lorebook-context-fixtures-v1; schema 1; fixture version 1. The vendored file is pinned byte-for-byte by Git blob SHA d68dc886d5ee8a96f3c4f5f0ca36743140650f61.

Run: `node build/tests/lorebook-context-fixtures.test.cjs` from the repository root. Test-only assets under build/ are excluded from extension packages. No runtime downloads or private data.

The test uses QoL's real combinedContextEstimate API with synthetic pre-matched entries. It maps the fixture's options to the existing API and checks the requested scenario in the returned comparison. The conflicting-creation-aliases vector is a documented compatibility deviation: QoL rejects the input rather than returning an unknown selection. The Archive lexical vector is intentionally excluded. The placeholder case exercises the existing resolvedContent boundary and QoL's estimator separately; no production matcher or placeholder resolver is replaced. The whitespace count is only a synthetic data-flow check. Evidence assertions check estimate defaults and provenance; these results are not verified native mechanics or token counts.

Update by copying a reviewed immutable Archive revision, updating the blob pin and expected contract/version, and running regression tests. Never silently update from main or change production behavior to satisfy a research assumption.
