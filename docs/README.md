# QoL developer docs

These docs cover the extension's runtime, storage, export formats and integration contracts. For installation, see the [main README](../README.md). Release changes are in the [changelog](../CHANGELOG.md).

## Runtime and builds

| Doc | What it covers |
| --- | --- |
| [Shared runtime](SHARED-RUNTIME.md) | Feature loading, shared modules, dependencies and settings ownership |
| [Shared capabilities](SHARED-CAPABILITIES.md) | Host operation flags, message contracts, storage and verification rules |
| [Android compatibility](ANDROID-COMPATIBILITY.md) | WebView startup, storage, clipboard, export and native adapter requirements |
| [Lite and Custom packaging](LITE-ISOLATION.md) | Feature asset ownership, package tooling and browser verification |

## Features and data

| Doc | What it covers |
| --- | --- |
| [Favorites and collections](FAVORITES-COLLECTION-MIGRATION.md) | Recovery, native collection queues, Later, IndexedDB and Listing Refill |
| [Options layout](OPTIONS-ORGANIZATION.md) | Layout profiles, custom pages, shortcuts and backup boundaries |
| [Lorebook import recovery](LOREBOOK-IMPORT-RECOVERY.md) | Native form verification, checkpoint resume and recovery events |
| [Context and Memory evidence](CONTEXT-MEMORY-EVIDENCE.md) | Context meter, saved Memory counts and generation details |
| [Research Export format](RESEARCH-EXPORT-FORMAT.md) | ZIP parts, history evidence, generation sidecars and import provenance |
| [Inspector diagnostics](INSPECTOR-DIAGNOSTIC-CONTRACT.md) | Protocol fields, timing semantics, privacy and completion markers |

Full QoL is the reference implementation. Android shares extension files through its native host, and Custom/Lite builds use the ownership contracts under `build/features/`. Keep code and the associated contract in sync when changing a feature. Schema versions in these docs describe file or message formats, not extension releases.
