# Persona history and editor navigation

## Chatbot editor

Enable **Quick section navigation** in Settings to jump between mounted native editor sections. The navigator detects visible fields and headings, follows scroll position, and supports left/right placement, instant or smooth scrolling, collapse and optional native field hints. Mobile starts collapsed. Advanced fields become available after opening the native Advanced section. Fields, drafts and validation are not modified.

Creator Tools can suppress the QoL navigator by exposing `data-sct-editor-section-navigator` or `data-creator-tools-editor-navigation` on its navigator. Localized or unlabelled native fields may need additional selectors.

## Persona-specific Chat History

Enable **Persona-specific Chat History** to access the Persona view of Chat Index. Select Personas by native UUID, Mini ID or unambiguous name; combine selections and optionally include previously observed Personas. Group results by Persona or chatbot. Persona Organizer provides direct filtered links.

Conversation associations use stable native UUIDs. The current or most recently confirmed native association is the default; previous observations do not imply original Persona or message authorship. Unverified records remain unknown. Existing unscoped Chat Index records are not reclassified.

The shared scanner and native conversation observations enrich this view without full conversation exports. Counts describe the matching saved dataset, not lifetime usage. Native message counts can include inherited or regenerated rows.

## Corrections and private sync

Manual corrections affect only the Persona history view. Enter a native UUID, Mini ID, unknown, or reset. A reset restores native evidence and is retained as a deletion marker to prevent older devices from restoring the correction.

In **Account & Sync**, enable **Sync private Persona history corrections** and apply the private scanner device preset. Each sharing device must opt in and use the same private scanner passphrase. The producer uploads, both uploads and downloads, and receive-only downloads without upload. Local-only and disabled do not transfer anything. This setting is device-specific and defaults to off.

Corrections are encrypted separately from scanner results, using the same enrolled key. A separate received-record store prevents background sync from overwriting local edits. Latest explicit edit wins; equal timestamp ties prefer reset, then stable UUID ordering. Conflicting conversation/bot identities are rejected. Device clocks should be accurate. No message contents, Persona notes, or reviews are included in the correction payload, and Archive receives nothing. Existing received corrections stay available locally when sharing is disabled.

## Limits

Native evidence does not establish the original Persona or individual message authorship. The local observation ledger is bounded to 4,000 records; scanner inventory and correction records are bounded to 50,000. Previously observed IDs are capped at 32 per conversation. Deleted Persona UUIDs remain usable. Current roster refresh requires verified native account access. Manual changes require the same account and a supported local lock.

Physical Android, localized editor layouts and production cloud synchronization require device testing.
