# Lite and Custom packaging

Full is the reference build. Custom/Lite packages use the same feature modules and include their dependency closure. These generated packages remain experimental until the selected combination has passed browser interaction tests.

## Feature ownership

`build/features/` declares primary runtime modules, exclusive Settings, CSS and background assets, message owners and shared dependencies. The manifest, registry and contracts need to agree. An omitted feature must not register its controls, timers, observers or background handlers. Omission must not clear the user's stored settings.

`content/auto-images.js` and `content/auto-voice.js` are independent. Image controls in Custom Pictures, Mini Panel and Settings use the `auto-images` owner. Existing per-chat preferences keep their storage keys; the inline IMG shortcut defaults off. Auto-AFK, My Creations auto-load and local tag aliases have their own runtime identifiers.

## Shared dependencies

- Local Lorebook writes require `DS_CHAT_LOREBOOK_MUTATE`; Context Keeper writes require `DS_CONTEXT_KEEPER_MUTATE`. Retain the associated background owners when including either feature.
- Native Memory Improvements (`native-memory-probe`) owns `nativeMemoryQualityProbe`, its Settings panel, `content/native-memory-probe.js`, `background/features/background-native-memory-probe.js` and `DS_NATIVE_MEMORY_PROBE`. It does not require standalone Context Keeper.
- The Private Lorebook Bridge owns native private Archive routes, review/handoff and local IndexedDB storage. It is not a general public Lorebook editor and does not attach the Archive automatically.
- Local Lorebook Recall is opt-in. It needs the local-entry dependency, send preflight and CSS, but does not enable Context Keeper, native Memory Manager or the private bridge.
- Smart Chat Folders and desktop chat width have dedicated runtime, style and Settings work; physical independence still needs generated-package testing. All/Any tag search is planned in `features.md`, not a selectable feature.

## Custom Pictures

`chat-picture-core.js` normalizes the existing `chatBackgroundMediaV1` records. `custom-pictures-menu.js` provides the shared menu. `chat-backgrounds.js`, `character-pictures.js`, `persona-pictures.js` and `picture-library.js` are separate runtime owners. The Library defaults off. Character Picture, Persona Picture, Automatic Images and Background Settings have independently owned scripts. Shared helpers remain when needed; no image migration or deletion is required.

RP format repair, Android toolbar, chat search, focus mode and character QoL profile styles have dedicated CSS files; preserve cascade order in Full.

## Build tools

| File | Purpose |
| --- | --- |
| `tools/build-lite-package.py` | Generates a test package from unpacked Full with a JSON profile containing `features: [feature IDs]`. Requires `--experimental` and rejects missing dependencies. |
| `tools/verify-lite-contracts.py` | Checks included/omitted primary assets, helpers, dependencies, manifest paths, background ownership, Firefox script order and Options script targets. |
| `tools/test-lite-packaging.py` | Positive and negative generated-package checks. |
| `build/custom-package-index.json` | Machine-readable asset/dependency map for website integration. |
| `build/update-custom-selection.py` | Updates recipes, preserving per-feature update decisions and leaving new feature updates off. |

The builder removes unselected exclusive assets, unused declared helpers, Settings script tags and unique placeholder mounts, and rewrites manifest and static background imports (including Firefox `background.scripts` where present). It excludes non-runtime development directories and generates explicit content/background build profiles. It does not publish, modify the source directory or change installed preferences.

Run `tools/verify-lite-contracts.py --profile profile.json --package-root out/`; `--strict` refuses unverified builds. Keep the source-only package index and module metadata in sync with runtime changes.

## Current boundaries

Shared `options.html`, `options.js`, Settings controllers, CSS, service worker imports, event routers and `content/main.js` still need feature-specific compatibility checks. Static asset closure does not prove that an arbitrary selection works in Chrome, Brave or Firefox. Test missing modules, dependency-only selections, disabled settings, clean installs and upgrades in the actual generated package. Full remains the supported release target; automatic website package updates are not established here.

See [Shared runtime](SHARED-RUNTIME.md) for loading and dependency conventions.
