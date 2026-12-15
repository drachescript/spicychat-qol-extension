# Favorites, Later and Listing Refill

## Favorites recovery

Enable Favorites Recovery under Favorites & Collections and open **Favorites → Recovered (QoL)**. Use **Scan native Favorites & collections** to retrieve the IDs currently returned by SpicyChat. The scan can be stopped; an incomplete scan does not replace the saved ID backup. The old Favorites history and older ID backups are still available. The native API can return fewer IDs than the searchable listing. Use **Scan Favorites** to check every listing page and **Scan account & collections** for an API-only read. QoL keeps the two observations separate and combines saved listing evidence only for the matching account. IDs missing from the API are not automatically removed. An old listing observation is not current membership.

Use the search, tag and status filters, select a page or all matching bots, then copy to Later or Later + QoL folder. Metadata is taken from saved bot records and cached Archive data where available. Use **Refresh missing metadata** under Backup & advanced tools to fill missing tags and names from local records, cached Archive data and public searches in batches of 40. This does not refresh membership or change collection assignments. The **Missing tags** filter shows bots without known tags; a search miss does not mean a bot has no tags. **Load next 12 missing titles/tags** reads details for bots on the current page. An Archive entry alone does not establish that a bot is a favorite.

**Copy Favorites beyond a chosen count to Later** keeps the first N uncollected IDs in the combined saved listing/API order out of the copy. It does not remove them from Favorites, and the API order is not a verified favorite date. For older IDs that are no longer returned, use a saved ID backup or import a previously exported backup. You can also copy all uncollected Favorites or make a targeted QoL folder.

## Native collections (official release; QoL migration reviewed)

The official December 14, 2026 announcement confirms 60 collections, 2,000 bots per collection, 120,000 combined memberships, and 2,000 main Favorites; favorites beyond that list can live in collections. Native collections are private and the native bulk picker is available on web and Android. These are announced limits, not measured server error responses. Multiple memberships are counted separately from distinct bot IDs. QoL does not truncate older observations that exceed a new announced limit.

The capacity panel reports saved counts, free collection slots only when the collection list is verified, and per-collection free space only for verified membership. It distinguishes IDs returned by the Favorites endpoint from collection-only observations and historical/recovered IDs. The multiple-memberships filter finds overlaps observed in verified collections; no observed membership is not proof of being unassigned when the scan is incomplete.

Export private collection backup creates local JSON of the saved account-scoped collection names and verified membership IDs, with completeness flags and observation time. Review collection backup for recovery checks the matching account and queues one selected collection at a time; IDs must pass the native Favorite check before assignment. It never restores missing native Favorites automatically, deletes collections, or sends collection data to Archive. Missing IDs can be retained in Later or QoL folders.

The native behavior verification checklist remains below.

Select bots from a completed native scan and use **Queue selected for native collection**. Choose an existing collection or enter a new name. Run the next pass and confirm the native operation. The queue remembers confirmed and skipped IDs. Each pass handles up to 500 IDs, with requests in groups of up to 20. Stop or leave the page to interrupt it; resume manually to check membership again before adding anything. A browser without Web Locks must use the native picker instead.

Assignment may change the main Favorites listing. The exact membership and favorite-status semantics are not verified. QoL does not automatically unfavorite bots. The native picker is still available. No native collection is deleted by the migration. Legacy removal queues are disabled on the collection layout.

## Split Favorites into numbered collections

After scanning Favorites and native collections, open Recovered (QoL) → Backup & advanced tools → **Split uncollected Favorites into collections**. Choose how many observed IDs to leave in the main Favorites list, a maximum size for each new collection, and a name prefix. For example, leaving 1,800 of 2,695 observed uncollected Favorites queues 895 for `Favorites 01`. Setting the amount to leave to zero sorts all observed IDs. The default planning size is 1,800; the official maximum is 2,000. The plan cannot exceed the remaining slots out of 60 saved collections. Existing destinations use their saved remaining capacity; an optional continuation prefix can be supplied for reviewed overflow plans. All destination capacity and account checks are repeated in the native writer before each pass. Older oversized queues remain saved but cannot bypass the new limits.

The preview uses account-scoped saved listing and API IDs, excluding known collection members. It does not infer original favorite dates or guarantee recovery of IDs missing from both sources. Numbered names skip existing names in the saved scan. Selected bots and QoL folder migrations can also use the split option (`S` in the destination picker).

Run the saved queue in passes of up to 500 IDs. Each pass uses the existing native confirmation and membership checks. The next collection is prepared automatically when the current one is finished and the next pass is requested. QoL checks the target's observed member count before adding and stops if the planned size would be exceeded. Native account limits, concurrent native edits and API errors still apply. Previously skipped IDs can be copied to Later. No background collection creation, automatic favoriting or unfavoriting takes place. The optional new-observation suggestion rule can retain a continuation prefix, but preparing and running the resulting plan still requires review. A successful verified assignment consumes that pending rule candidate. Source memberships are never removed automatically.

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

## Native behavior verification checklist

The current code has observed read paths for `/users/favorite-collections`, aggregate/per-collection character IDs, and `/users/favorites/characters` with `lastKey` pagination. The writer uses the native Favorite check and assignment routes with membership readback. These are existing observed contracts, not proof of new release behavior. Read scans remain explicit, bounded by time/request limits and cancellation; up to 60 per-collection fallback reads are allowed. Preserve positive observations when other reads fail.

Use a small dedicated test collection and known reversible test bots, compare web and Android, and capture redacted request status/body shape (no credentials, private names, or membership IDs in shared diagnostics). Verify:

- Main Favorites membership before/after assigning a bot; determine if it is an unassigned list or bounded global view.
- One bot in two collections; check independent native favorite status and membership readback.
- Remove from one collection, then the last collection; verify native heart and Favorite check.
- At 2,000 main favorites, add directly to a collection and verify whether native Favorite eligibility changes.
- Paginate until explicit native terminal cursor; capture repeated/unknown cursors, count mismatches and stable ordering. Test all 60 collections including incomplete aggregate membership and resumed explicit reads.
- Collection ordering/rename and deletion behavior; test whether deleting a nonempty test collection changes Favorites or other memberships.
- Capture actual error status/code for full collection and full collection count; local capacity guards are not observed server error codes. Do not deliberately fill an ordinary user account for testing.
- Verify the exact same outcomes and durable queue/account guards on Android; native adapters must enforce 60/2,000 and must not advertise unsupported writes.

Until these are established, no automatic removal/move, collection deletion or automatic creation without explicit reviewed passes. Native picker remains available.

## Testing

Check migration from a legacy coverage snapshot, failed commits, stale writers, extension restarts and large libraries. Compare the recovered IDs and make sure a metadata scan does not change native membership.

## v0.3.27 collection rule follow-up

With Favorites Recovery enabled, open ordinary native **Favorites → Manage collections**. Recovered (QoL) is not required. Refresh the native scan if needed, open **Configure sorting rule** / **Edit rule**, choose a destination, exact tags and/or whole-word name/title keywords and behavior in the single form, and keep **Include existing observed Favorites** enabled for backfill. Save the rule, select **Find in all observed Favorites**, review the plan and run the queued native assignments. Saved candidate counts are not match counts; use **Refresh missing tags & titles** if metadata is incomplete. The same existing queue and Web Lock are used from either view. The advanced recovery and bulk migration controls remain available in Recovered, collapsed by default. Closing Recovered discards its rendered card grid, not its saved data or selection state.

The existing local single-rule format remains readable (old records without a mode are manual). New keyword-only records require the updated reader. Old rules retain their exact semantics until edited and saved; the editor prefills previously suggested GL/Lesbian entries as name/title keywords. Configure one existing destination, up to 20 exact tags and/or 20 case-insensitive whole-word/phrase name/title keywords (or `*` alone in tags), whether to include existing observed Favorites on subsequent scan-triggered reviews, and an optional numbered continuation prefix. Tag and keyword conditions are OR-matched. The explicit **Find in all observed Favorites** action checks all returned native IDs plus retained candidates, even if the saved rule has no pending IDs. It never queues a historical-only ID absent from the native scan. Modes: manual review; automatically prepare a review queue after an explicit complete native scan; prepare and offer the first native write pass after that scan. Native confirmation is still required, even in fill mode. The public MAIN-world event bridge does not authorize unattended native writes. No per-favorite background listener or continuous scan is added. The rule uses saved metadata, does not infer eligibility from tags or collection membership, and leaves unknown/nonmatching IDs retained. Existing unique numbered continuation collections are reused before planning new ones; ambiguous names are not reused. Existing unfinished or skipped queues are retained, and only a completely verified queue from the same rule may be superseded. Unplanned capacity overflow stays pending. A failed, interrupted, partially verified, automatically resumed, or hidden scan cannot launch a rule write. Native eligibility, account, target, current capacity and membership readback checks remain unchanged.

The tag picker is bundled from [Archive data/tags.json](https://github.com/drachescript/spicychat-archive/blob/main/data/tags.json), verified blob `9becbb9e0c8da0c5e8e0cdc9846dd243e91ef6b2` (91 labels, including one historical label). GL and Lesbian are not in the catalogue; WLW is. Keyword matching is Unicode-aware and does not match GL inside longer words. No private organization records are sent to Archive. An explicitly requested metadata refresh can also request missing separate title fields through the existing bounded public search transport. Unknown metadata is reported separately from known nonmatches. Rule/queue readback compares structured values independent of object-property ordering while preserving array order and all fields. True conflicting edits and scan/route changes still fail closed; the editor reports the specific conflict.
