# SpicyChat QoL v0.3.7 — automated testing foundation

**Scope:** read-only inventory, existing-test audit and implementation recommendations. No production changes, publishing, version increase, testing dependencies, or native network calls. Source baseline: `spicychat-qol-v0.3.7-stats-actions-chrome.zip` (last delivered complete build, 460 files). The repository test audit uses `drachescript/spicychat-qol-extension` at `eb871ee25ea5c6024026ab2ab4aa13a06e2283a0`; its generated Custom index is v0.3.6, so its recipes are evidence, not proof of the unpublished v0.3.7 contract. Unfinished expanded Stats edits are not part of this baseline.

## 1. Files and interpretation

| File | Purpose |
|---|---|
| `feature-inventory.json` | 250 distinct IDs from catalogue, runtime/build map, lazy modules, panel names and supplemental reviewed contracts. Includes aliases, internal features, planned/experimental entries. **Not 250 independent user-facing features.** |
| `settings-inventory.json` | 816 declared setting keys, options/content defaults, declared owners, exact source references and platform restrictions. |
| `source-inventory.json` | Every file in the package, 412 JS module hashes, manifest registration, extension page IDs and ownership candidates. |
| `selector-inventory.json` | Literal ID, selector and QoL data-attribute candidates across source; no guarantee of unique mounted elements. |
| `route-demand-probes.json` | Actual VM execution of on-demand module selection across 26 synthetic routes with all boolean options enabled; not a browser feature test. |
| `coverage-audit.json` | Five existing test suites, CI references, static verifiers, feature-level gaps and 30 targeted proposed cases. |
| `review-queue.json` | Unknown ownership, behavior/routes, source-only modules and default mismatches. |
| `fixture-plan.json` | Fixture families, request policy, performance regression measurements and proposed test hooks. |
| `generate-inventory.cjs`, `build-audit.py`, `repository-contracts.json` | Repeatable offline inventory generation, using Node and Python standard libraries. |
| `validation.json` | Checks actually executed in this audit. |

The source census includes hidden/disabled features by design: it does not rely on toggles being enabled or the Settings search UI showing an item. Experimental and planned labels are retained; internal loaders, helpers, and alternate IDs are not discarded. Default-off is configuration evidence, not a claim that all subfeatures are disabled in every profile. Settings ownership references may be many-to-many. Actual support requires browser execution, especially Android/iOS. Missing behavior or route contracts remain explicit review items, not guessed facts. Source inventory includes files without a known owner; those are not silently omitted.

## 2. Existing coverage findings

The complete recursive repository tree contains four Python unittest files (60 named tests) and one older Node VM/assert suite. CI runs the four Python suites and static build/packaging/ownership validation. The Node suite covers lazy routes, helper isolation, omitted custom features, card matcher/cache invalidation, private editor guards and dynamic asset packaging. It still asserts version `0.2.87`; its tests cannot certify v0.3.7 unchanged. No Playwright suite or browser test framework was found in that repository tree. Separate Test Driver / Inspector repositories were outside this audit. Repository tests were inspected but not executed; the installed ZIP does not contain their required build files. Existing Inspector recordings establish historical observations, not automated regression coverage.

Static inventory findings: 208 setting keys lack explicit ownership in the available catalogue/owner map; 132 JS files lack a direct feature mapping in this extraction; 59 IDs have no reviewed behavioral description; 27 lack a route contract in the extracted data. These are contract-maintenance gaps, not necessarily defects. The `contextKeeperAutoCapture` default differs between options (`false`) and content (`true`); investigate first-run merge/preset behavior before deciding which default is correct. Do not change settings during this audit. Every uncovered implemented feature needs enabled/disabled, mount/unmount, persistence, supported/unsupported platform, and error tests. Planned items should not be required to render.

## 3. Proposed central architecture (free, no AI)

```
central Test Driver / orchestration CLI
  -> feature inventory + case registry + fixture profiles
  -> Node unit/VM tests, existing Python build tests
  -> Playwright Chromium extension browser (fresh profile per test)
  -> fixture HTTP/HTTPS services + deterministic API/state simulator
  -> Inspector sanitized diagnostic events + Playwright traces/metrics
  -> JSON/JUnit reports + baseline comparison + optional SCT consumer
```

Use Node's built-in test runner and Python unittest for fast pure checks, and Playwright for actual extension integration. Run headless Chromium on Hetzner CPU-only; no GPU/AI/API subscription needed. Headed Chromium under Xvfb is a fallback for extension/UI limitations. Use pinned dependencies and a lockfile only in the external test repository or excluded `tests/` tooling directory. Browser binaries/fixtures can be cached. Firefox packaging verification is separate from actual Firefox extension automation; use a dedicated Firefox harness as needed. Android WebView bridge/capability mocks and narrow/touch viewports catch many regressions, but native wrapper tests require a separate Android emulator or physical device. Mobile emulation is not proof of wrapper compatibility.

Keep the production archive allowlist unchanged. Do not put Playwright, test credentials, mock endpoints, fixture data, or testing-only commands into the distributed extension. Run the existing packaging checks on the normal distribution after adding test tooling. Do not include user data or production credentials in fixtures.

### Isolation: fail closed

1. Use disposable profiles, never the normal user browser or real logged-in cookies. Synthetic accounts A/B include UUID and non-UUID IDs, not actual IDs.
2. Run test browser, fixture service and extension background worker in a network namespace/container with outbound denied except loopback/local fixture network. Block public DNS/DoH and external proxy escape. The OS boundary is the primary guarantee. Do not rely on Playwright page routes alone: extension service workers, main-world scripts, WebSockets, redirects and helper tabs can bypass page routing.
3. Prefer a local deterministic HTTPS fixture gateway and synthetic host resolution for native domains and auxiliary services, with a test-only trusted certificate chain. Alternative: generate a test-only build that rewrites manifest host matches and endpoint constants to dedicated local fixture hosts, then compare its asset set/diff to the normal build. Keep these transformations out of release builds; never weaken production auth or certificate validation.
4. Fixture router implements only explicitly registered methods/paths and returns a recorded failure for unknown traffic. Simulate authentication, pagination, streaming, error envelopes, delayed responses and 429s. No requests forwarded to production. Capture and fail on unexpected egress or unhandled routes, including from service workers and worker tabs.
5. Create deterministic fixtures with synthetic text, IDs, media stubs and clocks. Tests that need a real platform contract must be an explicitly separate, manually approved live suite using a dedicated test account, with mutation limits; never run it by default. Ordinary CI stays free and offline.

## 4. Selectors and test hooks

Prefer existing extension-owned control IDs (`#scan`, `#idleSave`, `#connect`, settings card IDs and feature-panel anchors), feature IDs, accessibility roles and names. Use `data-dsq-feature-panel` only where it actually exists. Native UI fallback selectors need their own fixture contract: stable semantic attributes/roles, route-scoped containers, and documented fallback order. Avoid generated React/Tailwind class names, arbitrary `nth()` positions, translated text alone, or UUIDs that belong to users. Use synthetic identifiers in test assertions.

Future additions: additive `data-dsq-feature="<canonical-id>"` on a feature root and `data-dsq-action="<action-id>"` on its controls if current anchors are insufficient; no behavior changes. Reserve versioned stable action IDs in the test registry. Verify uniqueness and ownership in actual mounted DOM before promoting a candidate to a stable contract. Hidden and lazy features need a test that confirms no mount/observer/request when off, plus a test that toggles on and confirms one mount, then off and cleanup. Inspect the `feature-lifecycle` and `on-demand-modules` paths rather than adding per-feature polling.

Do not add public page-callable mutation methods, auth bypass, secret getters, arbitrary JS evaluation, network forwarding or unrestricted diagnostic queries. Prefer external fixture orchestration, existing settings, current extension UI and existing read-only diagnostic interfaces. Where needed, test-only hooks should be compiled out of release and constrained to allowlisted synthetic operations in the disposable test profile. Fake clocks, seeded storage, deterministic IDs and fault injection belong in harness/test adapters; no production backdoor. Gate release build with scan for test-only origin/flag/hook markers and package allowlist. The current task changes none of these hooks.

Inspector: preserve diagnostic protocol v1/v2 and existing source/request/response semantics. Collect bounded sanitized lifecycle, timing, count and result events only; use stable operation IDs generated by the harness, never raw account IDs, URLs with private parameters, chat content, prompt, cookies, tokens or secrets. Continue distinguishing missing/unavailable from actual zero. Do not repurpose telemetry to cause native mutations. Test with canary secret values and assert none appear in artifacts. Make result data suitable for later SCT integration without requiring SCT to run tests.

## 5. Phases and acceptance gates

- **Phase 0 — inventory contract:** review the unresolved queue, align canonical IDs with `build/features`, registry and settings owners, preserve all aliases, assign source/routes and explicit fixture requirements. Update the generator to consume source-tree recipes directly when the repository is available; keep the extracted recipe reference versioned. Fail CI on missing feature IDs/settings only after contracts are reviewed, not against today's incomplete mappings.
- **Phase 1 — offline runner:** install Playwright only externally; launch one clean Chromium profile, serve a fixture page, prove all production egress blocked and verify extension worker is running; run package tests and restore the old VM test with dynamic version assertion. Validate screenshots, traces and deterministic reporting.
- **Phase 2 — P0 safety:** persistence/account isolation, quota accounting/recovery, idle scanner, runtime stale recovery, privacy, native mutation readback, drafts, import/export, sync and managed SCT boundaries.
- **Phase 3 — broad behavior:** automatically generate smoke tests for each reviewed feature and its settings; add feature-specific assertions and explicit dependencies; then run enabled, disabled, route change, mobile and error variants. Test profiles individually before pairwise combinations. Each new feature must declare ID, expected behavior, settings, routes, fixture dependencies, selectors, privacy and tests. Tests remain part of development, not production dependencies.
- **Phase 4 — performance:** synthetic large fixtures; collect fixed-runner baseline and distributions across repeated warm/cold runs. Track p50/p95/max and exact scenario/version; separately record browser errors and correctness. Use same workload for regression comparison. Start with warning thresholds and tighten after baseline; correctness/data-loss regressions block immediately. Preserve artifacts with run ID, source hash, fixture hash, platform, browser version, test result, error class, metrics and sanitized Inspector data.

## 6. Performance targets to measure (not verified budgets)

The known 7.916 s Research Export startup freeze must be reproduced with equivalent checkpoint/state workload before claiming a fix. Prior 477 ms maximum on a different workload does not establish resolution. Measure start-to-first-progress, synchronous hydration and parse time, max/p95 long task, main-thread time, heap growth, IndexedDB request/write count, checkpoint bytes and UI updates. Keep readback and correctness gates independent of speed.

Also measure Bot Backup worker starts/concurrency and cancellation; quota ledger per-generation write cost and dedupe; 3,927-chat history import/resume, large chat rendering, idle scan budget and activity cancellation, card metadata caching, native memory UI v1/v2 bulk operations, folder flicker and layout shifts, Settings load and storage wait, account sync and Inspector overhead. Use synthetic datasets scaled to known issue patterns, not original private logs. Set explicit network call and resource limits as contract, calibrate time/heap thresholds on the target Hetzner host; GPU metrics optional and not required.

## 7. Reporting contract

Each case result should contain `schemaVersion`, `runId`, `project`, `buildVersion`, `buildSha`, `fixtureId`, `fixtureSha`, `featureId`, `caseId`, `platform`, `browserVersion`, `status` (pass/fail/skip/blocked), `reasonCode`, `durationMs`, `assertions`, `metrics`, `diagnosticEventCounts`, `artifactRefs`. Missing metrics are null with reason. A disabled feature's no-work test is a test result, not skipped unless the feature is intentionally absent from the build. A source-only finding is not a pass. The central runner must keep functional, performance, diagnostic and isolation outcomes independently identifiable.

## 8. Reproduce

```sh
node generate-inventory.cjs /path/to/unpacked-qol .
python3 build-audit.py /path/to/unpacked-qol
```

The generator executes only local, known source declarations and the pure module-demand function in a VM with minimal stubs. It is intended for trusted local QoL sources, not untrusted arbitrary extension archives; Node VM is not a security sandbox. It never opens a website. Run on a disposable environment as normal. Static pattern matching cannot infer every runtime branch; unknowns and heuristic requirements are reviewable. The testing infrastructure itself is proposed, not installed or operational yet.
