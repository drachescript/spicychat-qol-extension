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
