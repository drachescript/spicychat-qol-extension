# Build pipeline and rollback

The production workflows share `scripts/ci_build.py` and the pinned npm dependency
lock in `build/validation/`. Only the npm download cache is persisted; package
outputs and installed dependencies are rebuilt from current verified inputs.

- The Development builds workflow still publishes the rolling DEV release and
  its existing 14-day artifacts. The same validated job prepares the stable
  candidate. The second job serializes stable publication with the manual
  Release and Rebuild current stable release workflows.
- The stable job downloads the exact artifact from its own workflow attempt,
  verifies the checked-out source, package membership and bytes, version,
  checksums, notes, and source-bound Firefox validation report. If manifests
  differ, the stable packages are freshly built and linted.
- The auto-repair workflow can still dispatch Development builds with
  `repair_triggered=true`; automatic stable publication no longer depends on
  a separate workflow_run or repair follow-up dispatch.
- The Android compatibility observer now recognizes successful push-triggered
  Development builds with a final stable artifact; dispatched Development
  builds explicitly dispatch the observer after publication with the exact
  upstream run, tag and commit. Manual stable entrypoints keep their original
  observer triggers. No upstream extension artifact is executed by the observer.
- Manual release and tag-triggered release still require the manifest version
  to match the requested version or tag. Manual current-version rebuild still
  requires current main and an existing canonical tag. Automatic publication
  rejects an older stable version and superseded main.
- Release tag updates use the raw remote ref as a compare-and-swap lease,
  including annotated tags, and verify the remote target and relevant main
  ref before release asset mutation. A Git tag lease cannot atomically lock
  main or make GitHub Release operations transactional. A newer push during
  publication can cause a safe abort; the next validated build or a manual
  rebuild can repair a partially completed publication.
- A failed stable-only rerun may not have the same-attempt artifact; rerun
  all jobs or use the existing manual rebuild. No stale artifact fallback.
- The pull request validation workflow never publishes or uploads extension
  packages. It verifies normal and divergent-manifest paths, independent lint,
  exact package evidence, and original Custom/Core+OOC checks.

## Rollback

The exact pre-optimization tree is preserved in
[`backup/pre-build-optimization`](https://github.com/drachescript/spicychat-qol-extension/tree/backup/pre-build-optimization)
at commit `9db8b0eaabaea6802ce98caebe21f42101f4d5fe`.

Revert the production integration commit(s) via a normal reviewed revert PR.
Do not reset or force-push main, move historical release tags, or revert
unrelated changes. If only a stable publication failed, use the existing
manual current-stable rebuild after confirming main and the canonical version.
