# Generation statistics and S.AI Toolkit

QoL records model evidence from successful native responses using account scope, conversation ID, message ID and creation time. The display cache is bounded; its eviction or failure does not invalidate a committed model-evidence record. Chat exports and the generation display can request capture independently.

S.AI Toolkit 1.3.8 uses bounded IndexedDB operations and reconnects on stale database handles. QoL follows the same recovery principle without accessing Toolkit's private database or sharing private records. The existing capability marker and exact visible message-version match remain the compatibility boundary. A Toolkit label is a historical display hint, not a verified actual model. An ID-only or timestamp-only block does not prove that generation statistics exist.

On a failed write, QoL attempts a readback-verified local outbox before retrying the durable ledger. Routine recovery is silent; unresolved scoped model evidence can produce one dismissible warning per incident. A warning does not mean the chat itself was lost. Local storage may still be full or unavailable.

## Feature options

New optional features should have an individual, searchable Settings control, be disabled by default in both settings schemas, and perform no automatic requests or UI insertion while disabled. Preserve explicit settings, backups and synced preferences. Core safety and data-integrity checks are not separate optional user features.

The Lorebook header menu is under Character shortcuts. Only confirmed public attached books are listed; previews read one page on demand and never fetch all entries in the background. A native response without confirmed public visibility or matching identity is not previewed. Open the original Lorebook for the complete list.

For chat colors, enable Chat bubble customization and disable Prefer native Appearance colors if QoL should control them. Toolkit compatibility still yields background ownership to Toolkit when its corresponding custom color feature is enabled.
