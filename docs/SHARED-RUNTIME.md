# Shared runtime

Full QoL owns the feature implementation. Custom/Lite includes the required modules from the same source. Android has its own native wrapper and shares the extension files.

## Shared modules

| Feature | Shared code |
| --- | --- |
| Persona Backup and Persona Organizer | `content/persona-reader.js` reads native editor data and avatar information. The optional loader includes it once for either consumer. |
| Automatic Persona assignment | The Personas module owns the `DSQ_PERSONA_LAST` message. The Persona reader is an optional editor avatar provider. |
| Local Lorebook Recall, Scene Notes, Context Keeper and RP State | `content/reply-instructions.js` provides the shared send preparation path. Manual tracking does not need to enable automatic recall. |
| Mobile Bot Organizer | `content/mobile-bot-organizer.js` uses the existing Bot Organizer toolbar and storage. |
| Generation Metadata and Daily Message Limit | Shared generation observation infrastructure. |
| Public Lorebook filters | Native Narrow by Features is used for native feature filtering; `content/lorebook-search-filter.js` handles legacy cleanup. |

The Persona reader is a helper, not a selectable feature. Keep its web-accessible resource registration. `DS_PERSONA_RENDERED_SNAPSHOT` and `DS_FETCH_PERSONA_IMAGE_DATA_URL` are shared background messages for Persona reader consumers; existing route and sender checks apply.

## Loading and settings

`content/on-demand-modules.js` manages optional imports. `content/main-feature-demand.js` determines which modules are needed. `shared/feature-registry.js` describes available features; `build/features/` contains package ownership. Do not rename stored settings when moving their UI. Loaded JavaScript cannot be unloaded, but feature listeners, observers and timers can be detached when no longer needed.

The local diagnostics field `pageDiagnostics.featureRuntime` (`dsq-feature-runtime-v1`) describes observed optional imports and feature runtime state. A loaded module is not the same as an enabled feature. A build profile may include `sourceRevision`, `catalogueVersion`, `recipeSchemaVersion`, `explicitFeatures` and `requiredFeatures`; the existing `features` field is the installed dependency closure. Missing metadata is unknown. No private content or settings values belong in this report.

## Related docs

[Shared capability contracts](SHARED-CAPABILITIES.md), [Android runtime](ANDROID-COMPATIBILITY.md) and [Lite packaging](LITE-ISOLATION.md) cover host adapters and package ownership. Group-specific automatic Lorebook recall and image generation remain guarded until native participant selection and completion can be verified.

## Chat automation and Toolkit

Continue Queue and Auto IMG use the existing native reply checks, foreground ownership and action listeners. When Toolkit is detected and compatibility is enabled, the reply settle window is at least 2.2 seconds. Toolkit's delayed automatic regeneration does not publish its pending state, so this is a race reduction, not an inter-extension lock. External native send, regenerate, continue and recovery actions invalidate pending work. QoL-owned Continue clicks are excluded from its own cancellation listener. Failed-message retry requires the original error banner, unchanged draft and foreground token; manual recovery or editing cancels the retry. Native generation activity is positive evidence at dispatch boundaries; active Continue, Auto IMG and retry work is also included in cleanup/adaptive lifecycle protection. No new polling or observers are used.

Joint regression checks should include individual Light/Dark appearance overrides, native Chat Appearance, regenerated versions, recovery during retry, Continue Queue and Auto IMG, native attachment dialogs, long conversations and packaged browser builds. Do not change native Rulebook attachment behavior without a reproducible failure.

## Persona organization

`content/persona-organizer.js` stores the private organization record in `chrome.storage.local` under `personaOrganization`. The record contains `meta` (keyed by native Persona UUID), `order`, `customOrder` and `folders`. Each `meta` row can contain `alias` (display name, up to 120 characters), `title` (up to 160 characters), `note` (up to 500 characters), `folder` and `favorite`. Titles and notes are separate fields; existing notes are not converted to titles. Empty fields clear the corresponding label. The native Persona name, highlights, attachments and avatar are not changed by these edits.

The card and editor details panels write through the same verified local storage path. Editor controls sit between the native Name and Highlights fields, have no native form names, and suppress implicit native submission on Enter. Changes merge only the edited fields into the latest row, and an edit is rejected if that field changed since it was opened. The native picker reads the same record; display names and titles do not replace native identifiers used by assignment or export. The chat hero name link and user message-name links use the cached native name and avatar together, and fall back to My Personas when they are missing or ambiguous. The native Change Persona control and chatbot profile links remain separate. The existing critical and incremental message lanes provide keyboard accessibility; no separate message scan is required. It does not establish a historical per-message Persona association.

The existing Persona organization scope in general JSON backups preserves the full record, including titles and empty fields. Merge imports retain unrelated rows and fields. The private GitHub backup provider already includes the storage key. These are backup/restore paths, not automatic QoL Cloud sync. The Android wrapper uses the shared content code and ordinary local storage adapter; its live UI and restore path need verification.

Automatic Persona organization sync requires a separate opt-in data scope shared by desktop and Android. Do not treat private notes as ordinary preferences or silently include them in all-settings sync. The transport must preserve native UUIDs, cleared fields, folders, favorites and ordering, and reconcile concurrent edits at field level without dropping existing rows or blindly replacing the complete local record. The existing account sync service does not yet implement this data scope. Verify server admission and Android storage receipts before enabling it.

### Persona Manager presentation

The master organizer setting gates independent display name, title, notes, sorting, search, favorites, folders, local library, duplication and profile-link switches. `personaOrgChatNameMode` selects `native`, `alias` or `title`; missing or disabled fields fall back to the native name. The native name stays in the DOM for identity matching, backups and switching. No generation input or native Persona name is changed. Disabled options preserve `personaOrganization` data and remove their visible controls and active filters. Settings use the existing granular settings path; the private organization record still requires backup/restore until cloud and Android sync support is verified.
