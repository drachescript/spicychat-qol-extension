# DragonScript SpicyChat QoL — Privacy audit

**Review date:** December 23, 2026  
**Policy baseline:** December 5, 2026; original effective date July 7, 2026  
**Disposition:** Proposed policy revision for maintainer review; no publication or repository modification.  
**Scope:** Public desktop Chrome/Chromium and Firefox extensions, Android companion APK, shared QoL, and user-facing integrations and data destinations only.

## 1. Executive summary

The December 5 policy remains a sound structural baseline. It already distinguishes local processing from deliberate transmission, service-operator access, public Archive contribution, GitHub readable exports, translation, external webhooks, and Android-specific update and diagnostic handling.

The principal material omission is the v0.3.31–0.3.34 expansion of private recommendation and scanner functionality, account-scoped derived activity evidence, separately encrypted snapshots, Persona Library backup/sync, and recoverable incremental export workflows. The public policy now describes these separately from ordinary settings/list sync. It also corrects the Android diagnostic export description and makes public discovery queries visible as a privacy-relevant external flow.

No evidence of centralized feature-usage analytics was identified in the inspected source paths. This is a bounded static review, not proof that no transmission is possible in every feature, distributed package, or server configuration. Connection metadata, explicit synchronization and support reports remain distinct from analytics. Private chat text can be processed locally during statistics scans and retained in explicitly requested exports; it is not necessary to transmit such text for public recommendation catalog requests.

**Publication recommendation:** review the updated Markdown and the outstanding implementation/deployment questions in section 8. In particular, do not advertise all private sync categories as universally supported or independently verified end-to-end. No current evidence justifies removing the no-centralized-feature-usage-telemetry commitment.

## 2. Evidence and boundaries

| Item | Evidence reviewed | Status |
| --- | --- | --- |
| User-supplied baseline | Attached December 5 PRIVACY.md; older Google Docs text was not used to override it | Authoritative baseline |
| Desktop repository | [main reference 0c49b2a3](https://github.com/drachescript/spicychat-qol-extension/tree/0c49b2a3b9b22cd344cd3faae965f93d905de305); manifest version 0.3.34 | Source and published tag confirmed |
| Desktop release | [v0.3.34](https://github.com/drachescript/spicychat-qol-extension/releases/tag/v0.3.34), release page shows commit 0c49b2a | Published release listing retrieved; packaged binary not inspected |
| v0.3.35 | Maintainer-designated development version | Not established as published or present in reviewed source; planned changes not attributed to it |
| Android repository | [main reference 77c42d0](https://github.com/drachescript/spicychat-qol-android/tree/77c42d0f55c1623b4fb580e16ecc3c8211ab4e20); pubspec 0.1.90+168 | Current source version confirmed; actual latest signed APK release not independently established |
| Android release notes | [android-CHANGELOG.md](https://github.com/drachescript/spicychat-qol-android/blob/main/android-CHANGELOG.md), newest recorded heading v0.1.84+162; separate v0.3.33 host review documents | Changelog lags source. Do not equate source version or development candidate with public artifact |
| Repository privacy copies | Desktop and Android PRIVACY.md both returned blob 3e91aaef8d48870e48fce1fe5674b20429f89525, dated December 5 | Matching repository versions |
| Website | [privacy.html source](https://github.com/drachescript/spicychat-qol-website/blob/main/privacy.html), blob e6a6649905a264d2637d079f7a22535c541e3f52 | Source retrieved; live deployed page could not be independently retrieved |
| Archive | Public Archive repository, recommendation client, [integration documentation](https://github.com/drachescript/spicychat-archive/blob/main/docs/QOL-INTEGRATION.md), [mirror contract](https://github.com/drachescript/spicychat-archive/blob/main/docs/qol-data-mirror.md), mirror READMEs | Client and documented interfaces reviewed; deployed server and full public catalog contents not independently inspected |

Method: inspected representative privacy-sensitive source files, manifests, options/defaults, background entry points, sync transports, recommendation paths, Android native bridge/Flutter code and release notes retrieved through GitHub. Compared the Android source changes from the December 16 v0.1.84 review reference to v0.1.90. Code references below use the reviewed paths or commit pins where available; line numbers refer to the retrieved source, not a moving branch guarantee. Some GitHub code searches returned rate limits, so this was targeted source review rather than a complete repository clone and automated every-call-site scan. No live signed-in network capture, production server administration, device instrumentation, release binary decompilation or active penetration test was performed. No personal chat or backup repository contents were accessed.

## 3. Material changes since December 5

| Feature | Evidence/status | Policy impact |
| --- | --- | --- |
| Shared scanner / deep history | Desktop v0.3.31 onward, further recovery work v0.3.33; Android reviewed shared accumulator and foreground job integration | Explain native history processing, derived summaries, progress, separately enabled deep history and encrypted projection |
| QoL For You | v0.3.31 introduction; v0.3.32 Persona profiles and private sync; v0.3.33 separate metadata and feedback signals | Explain locally learned interests, ratings/reviews, exclusions, public metadata, sensitive derived preferences and optional external topic search |
| Private scanner / For You sync | Desktop separate transport and encryption; Android native vault and bridge source | Explain distinct opt-ins, device roles, pseudonymous scope, encrypted payloads, visible metadata and deletion limits |
| Persona history and corrections | v0.3.32 source/changelog | Explain IDs, name changes, history correction and private sync |
| Persona Library / Wardrobe | v0.3.34 source and published release notes | Explain local revisions, automatically discovered Persona backups, HTTPS avatar links, user-reviewed native restoration, separately consented encrypted Persona and avatar sync |
| Export recovery | v0.3.31–0.3.34 verified/recoverable histories, ZIP merge/import/cache; Android page journal candidate | Explain persistent local private content, incremental backup, clear vs delete, and conditional Android availability |
| Optional feature toggles | v0.3.34 default-off exposure for additional controls | Reassure about newly exposed features without claiming every historical switch is exhaustively audited |
| Android redaction and diagnostics | AppLogService and historical release notes; process-exit tracing in main.dart | Clarify redaction on export, raw local logs, compression, exit history and local numeric counters |
| S.AI Toolkit interoperability | v0.3.34 changelog states separate statistics storage and native message identity | Reassurance; no evidence of new external destination from this interoperability |
| Public mirrors | Archive Intelligence and Data README state initialized and unavailable until reviewed release | Do not claim live mirror or active QoL consumption from repository existence |
| Proposed semantic analysis of actual user chat messages to infer roleplay behavior | Discussed future feature; not established by inspected recommendation learning implementation | Exclude as shipped feature; future explicit consent and separate data-flow review required |

## 4. Desktop and shared functionality

### 4.1 Permissions and external requests

[manifest.json](https://github.com/drachescript/spicychat-qol-extension/blob/0c49b2a3b9b22cd344cd3faae965f93d905de305/manifest.json) contains required storage, alarms and unlimitedStorage. Optional permissions include downloads, notifications and idle. Required host access includes spicychat.ai and www, ts-lb.nd-api.com, prod.nd-api.com, cdn.nd-api.com, cms.cdn.nd-api.com, spicychat-archive-import.dragongraf.workers.dev, syncqol.drache.uk, data.spicychatarchive.drache.uk, spicychatarchive.drache.uk and spicychat.drache.uk. Optional origins include DeepL free/paid, Creator Tools, GitHub/API GitHub and broad HTTP/HTTPS patterns for feature-specific user-authorized access.

[PERMISSIONS.md](https://github.com/drachescript/spicychat-qol-extension/blob/main/PERMISSIONS.md) explains storage, site permissions, optional origins, notifications and Firefox disclosures, but the retrieved document does not enumerate all manifest-required Archive/Cloud hosts or optional idle in the same detail. It should be updated separately with the actual manifest and build-specific Firefox declarations. Permission availability is not proof of use; installed permissions are not user authorization to transmit every data category.

Browser source uses packaged background/content scripts. [background-entry.js](https://github.com/drachescript/spicychat-qol-extension/blob/main/background-entry.js) loads feature-specific modules; sync and GitHub modules have their own bootstrap. No new remote executable delivery mechanism was identified for standard browser packages. The Firefox packaged manifest and AMO listing were not independently obtained.

### 4.2 For You, public catalog queries and sensitive inferences

- [content/core-settings-defaults.js](https://github.com/drachescript/spicychat-qol-extension/blob/main/content/core-settings-defaults.js): initial personalForYouPlacement is native, personalForYouArchiveEnabled false, private reviews and recently seen tracking false.
- [content/recommendation-helpers.js](https://github.com/drachescript/spicychat-qol-extension/blob/0c49b2a3b9b22cd344cd3faae965f93d905de305/content/recommendation-helpers.js#L338): default profile includes manual/learned preferences, feedback, Persona links, with catalogTopics and archiveTopics false. At lines 873–874 optional topic search is exposed; lines 1150–1157 build a bounded topic list from chosen tags, interests, preferred traits and learned facets. Native public catalog search and Archive keyword requests are independent selectable paths.
- [background/features/background-discovery.js](https://github.com/drachescript/spicychat-qol-extension/blob/0c49b2a3b9b22cd344cd3faae965f93d905de305/background/features/background-discovery.js#L745): Archive candidate query restricts kind/pool/key, validates sender and feature settings, rejects extra request fields, uses GET with credentials omitted, no referrer and blocked redirects. Candidate lookups also include native verification and bounded public-ID enrichment. Native topic searches use the SpicyChat public search infrastructure.
- Ranking, reviews, profile corrections, preferences and exclusion logic are local. Profile and chatbot review content can also be explicitly exported or privately synced. Topic strings are not equivalent to full profiles, but may disclose sensitive interest categories. Public bot UUIDs can also convey browsing interests.

**Finding P1 — material policy omission:** the original reassurance should not be interpreted as saying that no interest-related data ever leaves a device. The optional topic search sends selected or learned public words to the chosen catalog. The amended policy identifies the separate controls, recipient, data fields and inference risk. Recommend a brief explanatory hint directly beside each topic-search switch and a test confirming disallowed payload fields and no query string in diagnostic summaries.

### 4.3 Scanner and stats

[background/features/background-idle-scan.js](https://github.com/drachescript/spicychat-qol-extension/blob/main/background/features/background-idle-scan.js#L28) uses 1800 seconds for the default idle mode; custom mode clamps the configured delay to 60–3600 seconds. This conflicts with any proposed default of 240 minutes: it is not verified in this version. [shared/your-stats-scan.js](https://github.com/drachescript/spicychat-qol-extension/blob/main/shared/your-stats-scan.js) and the recommendation helper coordinate native reads, derived accumulators and account-scoped progress.

Actual chat pages may be read for statistics; that is different from keeping full chat history in scanner snapshots. Scanner reports can include counts, bot/Persona IDs and progress and must not be described as anonymous simply because they omit message text. Native SpicyChat requests use established account/session access. Only the selected deep-history mode should read full history for the scanner; ordinary user-requested exports have a separate purpose.

The shared scanner projection in [shared/sync-service.js lines 1698–1721](https://github.com/drachescript/spicychat-qol-extension/blob/0c49b2a3b9b22cd344cd3faae965f93d905de305/shared/sync-service.js#L1698) constructs usage rows, Favorites IDs, verified collection membership and names, verified bot metadata, and inventory totals. Full message bodies, media URLs and individual page journals are not fields of this reviewed projection. Separate corrections and Persona library payloads are intentionally richer than that projection.

### 4.4 Persona and export data

[content/persona-organizer.js](https://github.com/drachescript/spicychat-qol-extension/blob/main/content/persona-organizer.js), [CHANGELOG.md](https://github.com/drachescript/spicychat-qol-extension/blob/0c49b2a3b9b22cd344cd3faae965f93d905de305/CHANGELOG.md) and sync-service source establish optional library/organizer, native backup/read paths, revisions, notes, local IDs, account history corrections and optional encrypted library transfer. Separate avatar consent is checked on the sync write path. Remote avatar fetches disclose the URL and connection information to the origin; local files do not need a network request merely to be selected. The user can consent to native restore/create operations. Review feature and storage migration defaults for old installations rather than claiming a universal default on every upgrade.

Export recovery, incremental ZIP restoration and merge features can hold the very content omitted from ordinary scanner summaries: conversation messages, metadata and Memories. Local persistence must be disclosed, particularly for interrupted export recovery and reusable caches. Export files outside application storage remain after clearing app/extension data. Verify each export/checkpoint deletion control and its actual scope; no universal automated deletion commitment is supported.

## 5. Sync, credentials and encryption

### 5.1 Ordinary QoL Cloud

[shared/sync-service.js](https://github.com/drachescript/spicychat-qol-extension/blob/0c49b2a3b9b22cd344cd3faae965f93d905de305/shared/sync-service.js) uses the syncqol.drache.uk endpoint and separate local auth/state keys. Ordinary settings/lists and changed/deleted keys are distinct from private ciphertext records. The options UI describes device link codes and local device credentials. Ordinary payloads should be assumed readable by the service operator unless independently shown encrypted client-side. HTTPS is not end-to-end encryption.

The public policy retains the earlier service description and explicitly distinguishes cloud account metadata, revision state, sync direction, ordinary records and separate private categories. It does not promise specific server retention periods or operator inability to access ordinary sync.

### 5.2 Private cloud paths

| Path | Contents | Controls and limitations |
| --- | --- | --- |
| Scanner projection | Bot/activity counts, Persona usage links, verified Favorites and collection membership/names, verified public metadata, progress totals | Device roles, scoped snapshot; no raw scanner chat bodies or media URLs in reviewed projection |
| For You | Profiles, preferences, reviews and chatbot feedback | Separate manual/automatic controls; automatic off by default; independent conflicts and direction |
| Persona corrections | Supported history association corrections | Separate opt-in, account scoped |
| Persona Library | Supported revisions/local Persona authored data and links; selected avatars | Separate consent and additional avatar permission; remote inbox/review path; size limits may exclude pictures |

Desktop [sync service lines 1623–1791](https://github.com/drachescript/spicychat-qol-extension/blob/0c49b2a3b9b22cd344cd3faae965f93d905de305/shared/sync-service.js#L1623) implements bounded manifest/chunk transports, revisions, a non-extractable PBKDF2 key input persisted in extension IndexedDB for automatic sync, 600,000 PBKDF2-SHA-256 iterations, AES-256-GCM, randomized salt and per-chunk IV, and associated data incorporating scope, snapshot id, chunk position/count and category. The plaintext passphrase is not intended to be retained or uploaded. Separate legacy and chunked For You paths are visible around lines 2000–2115. Supported private correction/Persona writes check device role, consent and cloud account linkage. This supports client-side encrypted content, not concealment of lookup keys, account/device metadata, time, size, revision, salt, IV or ciphertext.

**Finding P2 — defense-in-depth verification required:** the public content-message scanner transport checks extension sender, top-level SpicyChat origin, scope syntax and receiver/off constraints. The internal automatic path additionally rechecks configuration/account/device binding. At lines 1625–1665, the external content-message path does not visibly enforce every internal scope/consent comparison itself; the full caller and server authorization chain must be tested with mismatched scope, stale document and disabled configuration. This is an audit lead, not a demonstrated cross-account disclosure. Require explicit per-operation current account/role/consent verification at the final boundary and confirm that generic sync/backup cannot include vault material or private projections unintentionally.

### 5.3 GitHub experimental backups

[shared/github-backup-service.js](https://github.com/drachescript/spicychat-qol-extension/blob/main/shared/github-backup-service.js#L420) contains direct api.github.com and github.com/login calls, Device Flow, PBKDF2-derived AES-GCM keys and encryption/decryption. The private repository gate at approximately line 612 rejects readable Research copy batches if repository privacy/write access is unsuitable. The earlier policy correctly documents the default encrypted backup, explicit plaintext exceptions, independently enabled readable research copy, metadata visibility and Git history persistence. Retain it. Encoded chunk storage is not encryption.

Do not infer Cloud and GitHub encryption are interchangeable. GitHub may receive full conversations and Memories if authorized, unlike the ordinary scanner projection. A private repository is not the same as encrypted storage. Dropping a GitHub app connection does not delete earlier commits or copies. Confirm current encryption defaults, plaintext confirmations and actual token exclusion with a fresh-profile export and selected-category fixture; no production credentials were examined.

## 6. Android Flutter/WebView review

### 6.1 Native permissions and storage

[AndroidManifest.xml](https://github.com/drachescript/spicychat-qol-android/blob/77c42d0f55c1623b4fb580e16ecc3c8211ab4e20/android_app/android/app/src/main/AndroidManifest.xml) declares INTERNET, RECORD_AUDIO, MODIFY_AUDIO_SETTINGS and REQUEST_INSTALL_PACKAGES. Microphone hardware is optional. Application cleartext traffic is disabled; the update FileProvider is non-exported and grants URI permissions. No broad external-storage permission appears in this source manifest. The merged APK manifest, transitive plugin permissions, backup configuration/defaults and network-security exceptions were not independently verified.

[pubspec.yaml](https://github.com/drachescript/spicychat-qol-android/blob/main/android_app/pubspec.yaml) identifies Flutter WebView, path provider, crypto, provider, shared preferences, file picker and URL launcher dependencies. The source dependency list does not show a dedicated analytics SDK. This is not a full binary or dependency/SBOM scan.

[webview_screen.dart](https://github.com/drachescript/spicychat-qol-android/blob/77c42d0f55c1623b4fb580e16ecc3c8211ab4e20/android_app/lib/screens/webview_screen.dart#L1459) enables file and content access, cache and third-party cookies. The microphone handler checks foreground and SpicyChat origin, obtains Android mic permission and denies unsupported requests. Native clipboard/file operations should be carefully scoped to trusted document contexts. [settings_service.dart](https://github.com/drachescript/spicychat-qol-android/blob/main/android_app/lib/services/settings_service.dart) and [android_private_storage.dart](https://github.com/drachescript/spicychat-qol-android/blob/main/android_app/lib/services/android_private_storage.dart) implement local native storage and scoped data paths. App-private storage is an OS access boundary, not a blanket guarantee of at-rest encryption.

**Finding P3 — hardening/verification:** verify effective WebView file/content access, navigation and origin enforcement, redirect paths, document tokens, iframe calls, clipboard/download handlers, mic denial and current account switching. Narrow effective permissions when practical. Confirm Android manifest backup policy and whether sensitive app files are excluded from OS cloud backup/device transfer; current source manifest alone does not establish this. No exploit or actual unintended OS backup was demonstrated.

### 6.2 Private sync and platform parity

[android_private_sync_vault.dart](https://github.com/drachescript/spicychat-qol-android/blob/main/android_app/lib/services/android_private_sync_vault.dart) validates a current operation, native account and derived SHA-256 scope, cloud account and device. [PrivateSyncVault.kt](https://github.com/drachescript/spicychat-qol-android/blob/main/android_app/android/app/src/main/kotlin/uk/drache/spicychatqol/PrivateSyncVault.kt) uses AndroidKeyStore-backed AES-GCM wrapping and PBKDF2/AES-GCM operations. The Flutter bridge checks foreground, document token, trusted origin and reviewed versions. It does not return raw key material through the normal crypto operation interface. [bridge.js](https://github.com/drachescript/spicychat-qol-android/blob/main/android_app/assets/js/bridge.js) dispatches the private scanner and For You message contracts.

The [Android sync review](https://github.com/drachescript/spicychat-qol-android/blob/main/docs/android-qol-v0.3.33-sync-reliability.md) and [follow-up review](https://github.com/drachescript/spicychat-qol-android/blob/main/docs/android-qol-v0.3.33-backlog-candidate.md) describe receive-only read restrictions, progressive data sharing, durable acknowledgement, account gating, revision/compare conflict checks and guarded mass removal. They also expressly distinguish mock tests from physical-device verification.

**Finding P4 — platform release gate:** tested source and documented simulated fixtures do not prove that a real installed APK persists the private vault, stays receive-only after restart, verifies native identity after account switch, or supports every desktop category. The examined vault admission in webview_screen.dart around lines 4363–4378 explicitly allows reviewed shared QoL versions 0.3.32 and 0.3.33. Do not infer v0.3.34 host compatibility or Persona Library parity from desktop support. Test the exact signed APK and active shared bundle. Verify no private scanner requests or uploads in receive-only/disabled roles, no wrong-account snapshot imports, separate list directions, and no quarantined mass-removal replay. A quarantine/reconciliation issue is primarily data integrity; only treat it as disclosure if evidence demonstrates incorrect cross-account delivery.

Android export-journal source/review describes opt-in private page storage (128 MiB aggregate, scoped to verified native identity and conversation, with fresh-head verification). This is not ordinary scanner storage and can retain actual chat text. The review document says full physical-device testing is pending. Policy uses supported-build language rather than claiming every current installation contains it.

### 6.3 Diagnostics, updates and remote executable code

[app_log_service.dart](https://github.com/drachescript/spicychat-qol-android/blob/main/android_app/lib/services/app_log_service.dart#L232) maintains roughly 1 MiB rotation plus one rotated file. The retrieved implementation applies redactAndroidLog on reading/copying and staged exports (including query, bearer and recognized secret patterns); it does not establish universal sanitization of each raw stored log entry. [main.dart](https://github.com/drachescript/spicychat-qol-android/blob/main/android_app/lib/main.dart) logs historical app-process exit reasons locally. Release notes identify compressed export and bounded diagnostic measurements. No automatic diagnostic upload was identified in inspected native log code.

**Finding P5 — policy correction and data minimization:** use best-effort export redaction wording rather than implying exported logs always lack redaction. Add a redaction regression suite for raw vs staged/copy paths, bearer/refresh tokens, private URLs, query/path IDs, messages, exceptions and native bridge payloads. Test that clearing logs removes both rotating files and that temporary staged exports are cleaned up. Redaction and clearing behavior for every native diagnostic producer remain unverified.

[qol_update_service.dart](https://github.com/drachescript/spicychat-qol-android/blob/main/android_app/lib/services/qol_update_service.dart) contains a 12-hour automatic interval, GitHub API/raw content URLs, fixed public Archive catalog locations, compatibility and hash handling. [android_update_service.dart](https://github.com/drachescript/spicychat-qol-android/blob/main/android_app/lib/services/android_update_service.dart) uses public Android release/update metadata, including project website manifest and GitHub release information. The native host retains known-good/fallback bundle handling; Android installation remains subject to platform installation controls. Remote code integrity/hash checks are not a guarantee of authenticity independent of the trusted source. Verify signatures/trust roots, manifest hash requirements, rollback, redirects, APK signing identity and active bundle against installed artifact. Update fetches can expose standard network metadata.

## 7. External destination inventory

| Destination | Data and purpose | Evidence / caveat |
| --- | --- | --- |
| SpicyChat/NextDay AI pages, API, search and media | Site session, native requests, selected editor/chat operations, authenticated reads, public metadata and search words | Manifest/native bridges; normal site privacy practices apply |
| QoL Cloud | Account/device, credentials for authorization, ordinary settings/list patches and separate encrypted private ciphertext | Sync service; production logs/retention/access policies not verified |
| GitHub | Device Flow, authenticated repository writes, selected backups including private chat/Memory content if selected; public update requests | GitHub backup service and Android updater; readable exceptions separate |
| Archive API and public data hosts | Public candidate queries, bounded IDs, tags/keywords/themes, metadata and public contributions | Discovery, public integration docs, baseline; production log handling and ingestion redaction not fully verified |
| DeepL | Selected translated text/context, API authorization | [background/background-translation.js](https://github.com/drachescript/spicychat-qol-extension/blob/main/background/background-translation.js); provider retention not independently verified |
| Discord | Selected creator alert content and secret webhook URL | [background/features/background-creator-watch.js](https://github.com/drachescript/spicychat-qol-extension/blob/main/background/features/background-creator-watch.js); provider retention not independently verified |
| User-selected article/media/image origins | Address/lookup and request metadata; article fetch intended credential-less | [background/background-wiki-fetch.js](https://github.com/drachescript/spicychat-qol-extension/blob/main/background/background-wiki-fetch.js); verify image/media redirects and credential modes separately |
| Browser-provided writing assistant | Text passed to browser-provided API when available | Baseline describes vendor distinction; not independently traced for each browser |
| Optional Creator Tools connection | Authorized connection identifiers/status, operation context and revocable credential | [background/features/background-sct-inspector.js](https://github.com/drachescript/spicychat-qol-extension/blob/main/background/features/background-sct-inspector.js); only user-facing data flows in scope; server retention not verified |
| Inspector extension | Local compatible diagnostic markers, counts, timings/status, optional authorized onward sharing | [background/features/background-diagnostics.js](https://github.com/drachescript/spicychat-qol-extension/blob/main/background/features/background-diagnostics.js); separate controls/policy, no automatic transfer to QoL Cloud identified |
| S.AI Toolkit | Local compatibility and evidence correlation | v0.3.34 changelog documents separate statistics storage; Toolkit's own external features are outside QoL's policy |
| Android update channels | Public release/bundle requests, asset downloads, ordinary request metadata | Native update services; only signed/verified supported distribution should be used |
| Support channels and user-chosen exports | Files, chat exports, images, logs and private content the user chooses to share | Recipient/platform policies apply; user review essential |

Public Archive contribution remains a separate opt-in publication flow. The baseline's pseudonymous submission/deduplication identifier disclosure was retained conservatively; precise current ingestion payload fields and server retention need validation. Public lookup requests should not be confused with contribution. The Archive mirrors' READMEs describe copy-only public pilot data and no private learning, reviews or conversations, but say data is unavailable until a reviewed release; live mirror consumption was not established. No claim of anonymous network access or zero ordinary HTTP logging is made.

## 8. Outstanding verification and recommended actions

Priority reflects potential privacy impact or exposure, not a demonstrated vulnerability or incident.

| Priority | Action | Acceptable evidence |
| --- | --- | --- |
| High | Validate service-side cloud isolation, authentication, revocation, deletion of records and read/write scopes, backups and log retention | Sanitized API contract and test results showing wrong-account/device rejection, deletion behavior, operational retention and operator access |
| High | Verify private sync boundary and generic backup exclusions; native receive-only and scope guards | Two dummy accounts plus two devices, wrong-account/role tests, network capture using synthetic data, no secrets in export and precise storage inspection |
| High | Confirm actual published Android APK, merged manifest and active bundle identity | Public release tag/hash, signer verification, reproducible artifact inspection, real-device fixture; exact native role/consent tests |
| High | Confirm Android OS backup behavior, trusted WebView permissions and native bridge entry points | Merged manifest and backup rules, constrained file/content access tests, mic and bridge negative tests |
| High | Clarify optional topic queries before activation | UI hint plus network assertion: default no learned queries, enabling sends only bounded permitted topic fields or public IDs, never whole profile/reviews/messages |
| Medium | Test public Archive contribution eligibility and request payload | Synthetic public/private records; reject inaccessible/private fields; document pseudonymous submission metadata and retention |
| Medium | Check all ordinary backup categories for secret and private-state leakage | Synthetic tokens/keys/webhook URLs, exports across both platforms, explicit plaintext confirmation, ciphertext vs plaintext proof and repository visibility change tests |
| Medium | Test export journals, cache management and log cleanup/redaction | Interruption/resume, account/clone isolation, clear controls, OS files, exported copies and staged temporary files |
| Medium | Audit notification/webhook/translation, media and browser-AI destinations and credential mode | Per-feature network traces and provider documentation; verify disabled feature means no new transfer from it |
| Medium | Update permission explanations, website policy and both repository copies | Manifest-to-document comparison including optional idle and Archive/Cloud hosts; exact synchronized policy text and published-page smoke test |
| Medium | Review default/migration behavior for newly exposed feature toggles and old settings | Fresh install/upgrade matrix desktop Chromium/Firefox/Android; no opt-in enabled by unrelated preset |
| Medium | Confirm exact idle wait and user-facing custom control range | Source and UI consistency; reviewed default is 30 minutes, not a future proposed value |
| Before feature launch | Opt-in private-message semantic/behavior analysis for recommendation or RP features | Separate data-flow inventory, explicit consent, local/remote model distinction, sensitive inference controls, reset/deletion, account isolation and audit of every recipient |

Additional unresolved items: production deployment parity, Cloud provider/subprocessor list and regional storage, server retention and access/deletion process, network log behavior, Firefox store disclosures, merged installed Android dependencies, actual release APK contents, full desktop extension asset verification and complete feature toggle coverage. The proposed policy avoids asserting legal compliance, absolute security, universal at-rest encryption, exact server retention periods, full platform parity, or unavailable features as implemented. It is a technical drafting review; confirm applicable privacy-law/store disclosure obligations with qualified advice before publication.

## 9. Publication and maintenance

The companion policy is a complete replacement draft based on the December 5 document, not a patch. It preserves the July 7, 2026 effective date and uses the December 23 review date as the proposed last-updated date. It retains the FAQ and one unified public policy for desktop and Android, adds disclosures of new user-facing transfers and local retention, and links the canonical website.

If approved, synchronize the public website and both repositories in one documentation update, ensure any legacy Google Doc redirects users to the canonical URL, and separately revise permission/store disclosures where required. No publication, repository commit, release, user-account operation or service configuration change was made during this audit.
