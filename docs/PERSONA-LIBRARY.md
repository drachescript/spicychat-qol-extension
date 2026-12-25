# Persona Library & Wardrobe

## Getting started

Enable Persona Manager and Local Persona Library in Options. Open My Personas and select **Library & Wardrobe**. The earlier Local copies and Full Persona ZIP tools remain available. Library access uses the native account check, so sign in before opening it.

Choose **Back up all Personas** for an immediate capture. It combines the native roster with the cards shown. If the roster cannot be read, you can accept a visible-only backup. Check for unlinked or incomplete records afterwards. A filtered page can hide cards. The total displayed in the Library counts cards seen, and the slot count comes only from explicit native quota text.

Under **Automation & storage**, select a backup mode and save. Manual is the default. Enabling automatic capture starts with the current list. Discovery also checks the native roster at most once per day on a Persona list visit. Modification checks use visible cards, editor visits and detected successful native Persona requests. A successful request prompts a fresh read. A click alone cannot prove a change was saved. When backup protection is active on a recognized English Delete menu, the first click requests a fresh copy. Wait for confirmation, then select Delete again in the same menu within 30 seconds. A failed read pauses the action. If the menu closes or a different interface handles deletion, check your backup manually before removing anything.

**Check backups** verifies revision checksums and saved pictures. Retry linked backups checks the current roster and queues matching UUIDs. For a local-only Persona, restore a healthy revision or import your portable file. Filter by folder or sort by name, latest revision, last backup or favorites. Use Details & links to insert a rule by tag, name or title. Review it before selecting Add rules.

The existing editor reader can open an inactive tab. The queue saves progress between Personas, reads one editor at a time and shares account and Research Export locks. Optional idle continuation runs on Persona pages. It respects the scanner's receive-only and off roles for automatic reads. Use Resume after a failure or interruption. This queue does not run as an independent service after the browser closes. Native changes outside observed pages, requests that use other routes, and edits invisible in card summaries may require another manual backup.

## Backups and recovery

Revisions preserve different content, including long Highlights, names, organization, notes, available assignment rules, book observations and avatar references. Unknown or conflicting book evidence stays visible. A static response cannot prove the editor finished loading. Verify checks stored hashes and decodes any locally referenced image. It cannot certify current server state. Some fields including native creation times are often unavailable.

A local edit can differ from the native Persona. Review conflicting versions in Revisions. Choose a full version or restore one field locally. Avatar restoration keeps the picture and its reference together. Protected versions, the current copy, pending rotation versions and the last recoverable native copy survive routine cleanup. Clean revisions applies count and age limits and removes tracked unreferenced Persona images. The storage estimate counts referenced serialized data before browser overhead.

Export all, selected records, a single Persona or a revision. JSON files are private and unencrypted. Keep an independent copy outside your browser. A file saved through the file picker is read back before the last verified time advances. A regular browser download can only be reported as requested. Optional automatic downloads run on eligible Persona visits after changes, at most daily. Browser policies can prevent them. Keep URL-only backups together with the original images.

Import accepts Library JSON, uncompressed original Full Persona ZIPs with SHA-256 entries and compatible older JSON records. Confirm ownership for legacy data. The Library checks its account and checksum and keeps existing versions when content conflicts. Imported identities require native review before linking. Missing image data, ambiguous mappings or unsupported ZIP formats require manual attention. Existing Local copies can be imported explicitly to avoid assuming their account.

## Activating a Persona

Choose Activate. An available native instance can be opened directly. Otherwise QoL offers a draft for the native form. It does not submit the form, delete a Persona, change the default or bypass account limits. When the native quota is unknown, check available capacity with SpicyChat first.

For guided rotation, choose a backed-up outgoing Persona. Review scanner matches and use Details & links to check related chats and rules. Coverage can be incomplete. The outgoing backup must match a fresh editor read and have verified attachments, avatar and non-default status. The incoming copy needs a prepared avatar. If book information is unverified, confirm that you will review and attach the books in the native editor. If these checks cannot pass, the guided replacement stops. It is not safe to assume that a deleted native Persona can be restored with the same UUID.

A checkpoint protects both versions and retains the prepared picture. If you change the incoming revision, review it before restarting rotation. Any native removal remains a separate decision in SpicyChat. Return to Continue, check the prefilled name, Highlights and avatar and reattach books manually. If creation fails, keep the checkpoint and use Recover outgoing if needed. Recovery still requires capacity and native approval. Use Link created Persona to confirm the exact new UUID. Matching text alone never links a Persona.

Permanent IDs use the original UUID for a first native capture or a fresh random UUID for a local creation or duplicate. Mini IDs use existing collision rules. Enable linked assignment in Automation & storage to resolve a permanent ID through the current verified mapping. The original rules remain in place. Historical native IDs can be viewed together in Chat History. Recreating a Persona does not reconnect native conversations.

## Images and sharing

Use a local file, saved avatar or HTTPS image URL. The explicit URL action contacts the host without cookies or referrer. The host must permit direct browser access. Redirects, unsupported formats, images above 5 MiB and images over 16 megapixels are rejected. PNG, JPEG and WebP are supported. Shared Persona images use a content digest. URLs can expire. An original editor URL is retained when its bytes match the saved upload. Native recompression can prevent that match. The existing Lorebook cover restrictions and storage remain separate.

Private Persona sync is off by default. Configure encrypted scanner sync in Account & Sync first. Enable private Persona sync separately on each device in Automation & storage. It follows scanner direction and uses a separate encrypted snapshot. It shares text, notes, rules, source URLs, revisions and identity history. Choose **Include saved avatars in private sync** on sending and receiving devices to share pictures. All devices with the Persona decryption key can decrypt the snapshot. Turning off pictures prevents new uploads and skips importing them. It does not erase previous cloud copies. The uploader prioritizes current pictures and skips files beyond a shared 760,000-character image budget. If the snapshot is too large, the uploader retries without the new pictures. Keep a portable backup for all images. Local active bindings, automation preferences, pending jobs and deletion instructions stay on the device. Review received copies before merging. The encrypted transport permits 19 chunks of 34,000 compressed bytes. An oversized update stops without replacing the remote snapshot. Disabling sharing prevents further transfers and does not erase existing cloud data.

## Compatibility and validation

The patch extends the existing Organizer, Reader, native roster bridge, automatic assignment, Chat History and private sync service. It keeps the extension version at 0.3.34. Full and Recommended Lite Chrome and Firefox packages were built. Custom packages need the Organizer, its reader and the account bridge. Custom combinations, authenticated SpicyChat, cloud acceptance and physical Android operation have not been verified.

Simulated storage tests covered account isolation, failed writes, retention, duplicate names, 7,200-character Highlights, old ZIPs, a conflicting import and resuming a pending read. Real WebCrypto tests used a simulated cloud transport. Dialog and decoder tests used test doubles. In a sample with 100 local Personas of 2,000 characters each and a separate record with a protected revision, the serialized library used about 250 kB excluding avatars. Creating the batch in simulated storage took roughly 40–150 ms. Device storage and native reader latency are additional. Changes serialize the account library and can cost more on very large collections.

### Android integration

Bundle the changed content scripts, stylesheet and settings label. Check the verified account bridge, Web Locks, strict reads, write acknowledgements and round trips of multi-megabyte image values. Keep Library, image, consent and inbox keys private and account-scoped. Support the existing rendered-editor request and file selection workflow or report incomplete captures. Verify JSON downloads, helper lifecycle, SPA navigation, process restarts and the receiver preset. Hosts with a separate sync implementation need the Persona Library transport, consent binding and encryption domain from shared/sync-service.js. Scheduled file downloads are disabled on the Android host. No APK or Archive service change is included.


## Persona organization and folder order

Persona Organizer continues to store local display names, titles, notes, favorites and folder membership separately from native Persona definitions. Under its own **Quick folder browser** setting, both My Personas and the native chat Persona picker expose folder buttons with counts of currently loaded Personas. The browser only filters existing native cards or radio options; it does not select a Persona, change the native draft or load additional pages.

Use **Manage folders** to create, rename, remove or bulk move Personas into folders. Reorder folders with a drag handle or up/down buttons. Existing folders defined in Settings are still edited there; their order can be changed in the folder manager. Folder ordering is preserved by the existing organization JSON backup/import and storage cleanup. Existing Persona ordering remains available separately.

Sort by native creation time after explicitly reading saved usage/dates where a settled account-verified local revision has a native creation timestamp. Missing dates stay unknown, not substituted with local backup or discovery dates. The in-chat picker uses visual ordering without rearranging native radio DOM ownership.

Existing private Persona Library sync can share captured per-Persona folder/title/note fields in its separately opted-in encrypted snapshots. Under the existing private Persona sync consent, a producing device can explicitly choose **Share folder order snapshot** in Library preferences. Only folders used by a freshly verified native Persona roster for that account are included. Review the exact order before sharing. Receive-only devices can review and apply a received order to matching local folders; other folder positions remain unchanged. No native Persona or folder is created, deleted, or moved between folders. Empty and unrelated folders are not shared. The latest snapshot wins, with a deterministic tie-break; applying a received order never automatically republishes it. Older devices may not understand this optional field. Local backup/import still preserves the complete order.
