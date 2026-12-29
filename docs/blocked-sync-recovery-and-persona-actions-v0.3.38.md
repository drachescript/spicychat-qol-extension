# Saved-list recovery and Persona actions

## Saved-list recovery

The blocked-list journal continues to quarantine remote removal of 25 or more
local entries. A review reads the complete outstanding cloud list pages without
applying the projection or advancing its cursor. An upload-capable device can
explicitly keep the affected local entries. Confirmation re-reads the cloud,
compares the exact reviewed IDs and operation revisions, and records newer
local add operations. A successful journal write is not an upload receipt;
Sync now is still required. Download-only devices cannot reassert cloud data.
Unexpected cloud changes, malformed shards, missing journal evidence and
unconfirmed storage operations fail closed.

Native Android must provide equivalent authoritative storage transactions
across content, Options and background ownership transitions. Web Locks only
coordinate contexts sharing the same lock origin; they cannot substitute for
native compare-and-set across separate WebViews. Do not automatically accept
the quarantined removals, clear the local ledger, or change device direction.
The Options message routes are DS_QOL_SYNC_REVIEW_BLOCKED_QUARANTINE and
DS_QOL_SYNC_KEEP_QUARANTINED_BLOCKS; the second requires the exact review
digest. Provide an equivalent native review-and-confirm transaction if the APK
owns ordinary list synchronization. Return a verified receipt only after the
normal sync completes.

DS_BLOCKED_BOT_ADD_RECORDS and DS_BLOCKED_BOT_REMOVE_RECORDS must return
authoritative saved membership or an explicit unsupported-operation result.
Do not return success for an in-memory or queued write. The shared runtime
supports callback and Promise results, verifies readback, and never replays an
ambiguous timeout through a second writer. A successful bulk action closes the
selection toolbar; any unverified entries remain selected.

## Persona actions and backup

The native three-dot menu retains native actions and receives just one QoL
action entry. QoL-only controls move into a compact dialog. The Full Persona
Backup feature also supports choosing one rendered Persona, using the same
editor reader and ZIP/manifest integrity format as the all-Persona export.
The download includes the selected Persona's QoL organization metadata when
available. Missing editor or association evidence is classified as partial or
failed, not fabricated. The feature retains its opt-in setting.

## Compatibility and verification

Existing encrypted shard formats, keys and account scope are unchanged.
Private For You automatic download acknowledges only after strict readback
from local storage, including background receipt verification. Existing local
deletion guards are retained; a new authenticated cross-device causal
tombstone format is not introduced without coordinated migration.

Physical Android and authenticated desktop verification remain required for
native Persona menu availability, single backup downloads, blocked-list
persistence after restart, ownership handoff, cross-device receipts, and
quarantine review. Native app update channels, app-link handling and WebView
recovery reside in the APK project.
