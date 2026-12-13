# Favorites, Later and Listing Refill

## Favorites recovery

Enable Favorites Recovery under Saved Bots & Lists and open **Favorites → Recovered (QoL)**. Use **Scan native Favorites & collections** to retrieve the IDs currently returned by SpicyChat. The scan can be stopped; an incomplete scan does not replace the saved ID backup. The old Favorites history and older ID backups are still available. The native API can return fewer IDs than the searchable listing. Use **Scan Favorites** to check every listing page and **Scan account & collections** for an API-only read. QoL keeps the two observations separate and combines saved listing evidence only for the matching account. IDs missing from the API are not automatically removed. An old listing observation is not current membership.

Use the search, tag and status filters, select a page or all matching bots, then copy to Later or Later + QoL folder. Metadata is taken from saved bot records and cached Archive data where available. Use **Refresh missing metadata** under Backup & advanced tools to fill missing tags and names from local records, cached Archive data and public searches in batches of 40. This does not refresh membership or change collection assignments. The **Missing tags** filter shows bots without known tags; a search miss does not mean a bot has no tags. **Load next 12 missing titles/tags** reads details for bots on the current page. An Archive entry alone does not establish that a bot is a favorite.

**Copy Favorites beyond a chosen count to Later** keeps the first N uncollected IDs in the combined saved listing/API order out of the copy. It does not remove them from Favorites, and the API order is not a verified favorite date. For older IDs that are no longer returned, use a saved ID backup or import a previously exported backup. You can also copy all uncollected Favorites or make a targeted QoL folder.

## Native collections (experimental)

Select bots from a completed native scan and use **Queue selected for native collection**. Choose an existing collection or enter a new name. Run the next pass and confirm the native operation. The queue remembers confirmed and skipped IDs. Each pass handles up to 500 IDs, with requests in groups of up to 20. Stop or leave the page to interrupt it; resume manually to check membership again before adding anything. A browser without Web Locks must use the native picker instead.

SpicyChat can move bots out of the main Favorites listing when they are assigned to collections. QoL does not automatically unfavorite bots. The native picker is still available. No native collection is deleted by the migration. Legacy removal queues are disabled on the collection layout.

## Split Favorites into numbered collections

After scanning Favorites and native collections, open Recovered (QoL) → Backup & advanced tools → **Split uncollected Favorites into collections**. Choose how many observed IDs to leave in the main Favorites list, a maximum size for each new collection, and a name prefix. For example, leaving 1,800 of 2,695 observed uncollected Favorites queues 895 for `Favorites 01`. Setting the amount to leave to zero sorts all observed IDs. The default collection size is 1,800 and the planning maximum is 2,000; neither is a confirmed native storage limit.

The preview uses account-scoped saved listing and API IDs, excluding known collection members. It does not infer original favorite dates or guarantee recovery of IDs missing from both sources. Numbered names skip existing names in the saved scan. Selected bots and QoL folder migrations can also use the split option (`S` in the destination picker).

Run the saved queue in passes of up to 500 IDs. Each pass uses the existing native confirmation and membership checks. The next collection is prepared automatically when the current one is finished and the next pass is requested. QoL checks the target's observed member count before adding and stops if the planned size would be exceeded. Native account limits, concurrent native edits and API errors still apply. Previously skipped IDs can be copied to Later. No background collection creation, automatic favoriting or unfavoriting takes place.

## Merge folders and collections

In Recovered (QoL), open **Backup & advanced tools** after scanning. **Native collection → QoL folder** copies its members to Later and adds them to an existing or new folder. **QoL folder → native collection** queues the folder's bots for an existing or new native collection. Each ID is checked before adding; bots that are not verified native Favorites are skipped. The original folders and collections are not deleted. Existing assignments are kept.

## Scan storage

The listing scan batches changed metadata into a checkpoint every six pages or roughly 15 seconds, whichever comes first, and flushes on stop or completion. Unchanged records are skipped. A browser crash can lose the pending batch; scan again to recover it. The current Favorite History format is unchanged for backups and sync. `dsFavoritesNativeMembershipV1` stores separate account-scoped API and listing observations. Generic local-data cleanup retains Favorites and Later metadata outside the current ID lists.

### Desktop coverage database

Desktop Favorites recovery uses `DSQ_FAVORITES_COVERAGE` with `read`, `chunks`, `stage`, `commit` and `abort`. The extension-origin database is `dragon-spicychat-qol-favorites-coverage-v1`; the active pointer is published only after the ordered metadata chunks are verified. A generation UUID is a local snapshot identifier, not an account ID. A stale writer cannot publish against a different generation. The previous committed generation and the old local-storage snapshot are retained. Abandoned staging chunks may be reclaimed on a later explicit save after 24 hours. No migration of native Favorites or collection memberships occurs.

Existing legacy coverage is read when the new desktop database has no active snapshot. The next successful recovery save moves that snapshot into IndexedDB. Android retains the existing V2 local-storage implementation; no new native capability is claimed. Favorite history, sync projections, native collection queues, and ID backups retain their existing storage formats.

Limits: 300,000 distinct coverage IDs, 80 IDs per chunk, eight chunks per request, at most eight pending generations, and 4 MiB per metadata chunk. Failed reads or writes do not replace a verified snapshot with empty data. Reload stale Favorites tabs after an extension update before using the store.

## Listing Refill

Refill uses the current listing filters and loads additional matching cards. Hidden native card slots collapse so the remaining cards move up. Extra cards join the native grid where the two containers share a compatible layout; they remain separate if the layout cannot safely be joined. Dimmed cards remain in the grid. Refill does not run in native selection mode or on the QoL Later/Recovered views. The existing mobile restriction remains.

## Source files

| File | Purpose |
| --- | --- |
| `content/favorites-recovery.js` | Recovery page, ID backups, scan, migration queue |
| `content/card-token-main.js` | Authenticated Favorites/collection reads and explicitly confirmed collection writes |
| `content/favorite-bots.js` | Native Favorites UI and selection tools |
| `content/later-bots.js` | Later and Bot Organizer migration |
| `content/list-fill.js` | Refill, candidate checks and grid integration |
| `content/styles/remaining-styles.css` | Native card slot and refill layout |

The legacy storage path uses the existing Later and Bot Organizer records, `dsFavoritesCoverageV1`, `dsFavoritesIdBackupV1` and `dsFavoritesNativeCollectionJobV1`. The queue checks the account before writing. Native collection observations are saved separately from the old ID backups. Unknown pagination encodings, request errors and inconsistent collection counts stop the scan rather than inventing missing IDs.

## Related contracts

See [Shared capabilities](SHARED-CAPABILITIES.md#favorites) for the journal, metadata lookup and collection transaction schemas.

## Testing

Check migration from a legacy coverage snapshot, failed commits, stale writers, extension restarts and large libraries. Compare the recovered IDs and make sure a metadata scan does not change native membership.
