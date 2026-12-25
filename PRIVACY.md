# SpicyChat QoL — Privacy Policy

**Effective date:** July 7, 2026  
**Last updated:** December 23, 2026

## 1. Overview and scope

SpicyChat QoL is an independent DragonScript community project that adds user-configurable tools to the SpicyChat website. This **single policy applies to both** the Chrome/Chromium and Firefox browser extensions and the **SpicyChat QoL Android companion app**, including the shared QoL features and Android-native functionality described below. It may be published in both the extension and Android repositories; both copies refer to the same data-handling policy. The canonical public version is [spicychatqol.drache.uk/privacy.html](https://spicychatqol.drache.uk/privacy.html).

SpicyChat QoL is not affiliated with, endorsed by, or operated by SpicyChat or NextDay AI.

QoL is **local-first** where practical. Extra features are selected by the user; installing QoL does not by itself authorize a new external integration. Installing it does not automatically upload the user's chats or all locally stored data to DragonScript. Features that contact SpicyChat, a user-selected service, GitHub, or a DragonScript-operated endpoint are explained below. Feature availability and settings can differ between browser builds, Android, and custom/Lite builds.

### 1.1 Feature usage telemetry, optional services and developer access

QoL does not collect centralized feature-usage telemetry: it does not automatically report which features a user enables, disables or actively uses for analytics purposes. Local feature settings, local activity statistics and diagnostic counters are distinct from centralized analytics. The community survey is voluntary and is not populated from extension data.

This does **not** mean that information can never reach DragonScript-operated services. When a user explicitly configures optional QoL Cloud synchronization, selected settings (including feature preferences), supported lists and account/device metadata may be transmitted and retained for synchronization (section 6). Other optional integrations, public Archive contributions, managed Creator Tools connections and voluntarily shared support reports have separate data flows described in this policy. Public catalog and update requests may also disclose ordinary network metadata. Configured workflows may run automatically after authorization, including on a schedule.

The browser's SpicyChat host permissions allow the extension to access the site within the user's browser to deliver its features. They do not by themselves give the developer remote access to the user's device, local extension storage, account or private conversations. The developer has no routine access to data stored only on the user's device, but administrative access to data retained by DragonScript-operated services may be possible. Ordinary Cloud settings and list sync should not be assumed to be inaccessible to the service operator. Separately enabled private sync categories use client-side encryption as explained in section 6.1; that does not conceal all account or transfer metadata. Ordinary local QoL functionality does not require a DragonScript account or Cloud Sync.

## Privacy FAQ

**Does QoL track which features I use?**

QoL does not collect centralized feature-usage telemetry or automatically report feature usage for analytics. Local feature settings and activity statistics are not the same as analytics sent to the developer.

**Why does the extension need access to spicychat.ai and www.spicychat.ai?**

The extension needs site access to read and modify the SpicyChat interface and use the site's available features. The permission is granted to the extension running in your browser; it does not by itself give the developer remote access to your account, browser, chats or local storage.

**Can QoL read my chats or Memories?**

Enabled features such as chat search, exports and Memory Manager can process accessible private content locally or submit requested operations to SpicyChat. Installing QoL does not automatically upload your private chats or Memories to DragonScript. Optional integrations can transmit selected content to their specified destinations; see the full policy.

**Do I need a QoL account or Cloud Sync?**

No. Ordinary local QoL functionality does not require a DragonScript account or Cloud Sync.

**Can Cloud Sync receive my feature settings?**

Yes. If you enable settings synchronization, the DragonScript-operated service receives and retains the selected settings, which may reveal which features are enabled, as well as selected list data and account/device metadata within the configured scope. This supports synchronization, not feature-usage analytics. Private scanner, recommendation and supported Persona snapshots have separate encrypted synchronization controls.

**Does QoL For You send my chats or interests to an AI service?**

QoL For You ranks recommendations locally using enabled signals such as Favorites, usage counts, public bot metadata, reviews and preferences. The ordinary recommendation scanner does not send private conversation text to Archive. Optional topic-based discovery can send public search words reflecting your interests to SpicyChat's search infrastructure and, if separately enabled, to Archive. An encrypted private sync option can share selected profile and scanner data with your linked devices. See sections 5.2, 6.1 and 8.

**Can the developer access my data?**

The developer has no routine access to data that stays solely on your device. Administrative access to data stored by DragonScript-operated services may be possible. Ordinary settings/list synchronization is distinct from encrypted private snapshots; encryption protects snapshot contents under the conditions described in section 6.1, not every item of service metadata. Data you deliberately share in support reports or other integrations may also be received.

**Does local-first mean nothing ever leaves my device?**

No. QoL may communicate with SpicyChat to perform requested or enabled features, fetch public catalogs or update information, and use optional configured services. Network requests can reveal ordinary connection metadata such as IP addresses and request times. Some configured workflows run automatically or on a schedule. The full policy explains destinations and data categories.

**What about GitHub backups and other integrations?**

Optional GitHub backup, DeepL, Discord webhooks, public Archive contribution and managed Creator Tools connections have separate data flows. GitHub backup content is encrypted on-device by default, with explicitly selectable unencrypted exceptions; repository metadata and some indexes are not all encrypted. Review the corresponding policy sections before enabling an integration.

**Can I inspect the source or ask a privacy question?**

Yes. The main browser extension and Android app source are public. The full privacy policy and permission explanations describe the intended data flows. Report concerns through project support; do not share unreviewed private logs, credentials or chat exports.

See the [permission explanations](https://github.com/drachescript/spicychat-qol-extension/blob/main/PERMISSIONS.md) and the detailed sections below for limitations, retention and optional integrations.

## 2. Information QoL can access or process

Depending on enabled features, QoL may access or process:

- Local settings, feature states, enabled filters, device preferences, and sync selections.
- Character, creator, chat, Lorebook, and Rulebook IDs, names, titles, URLs, images, tags, ratings, message counts, availability, and public or otherwise accessible metadata.
- Blocked, Not Interested, Favorite, Later, followed-creator, opened, recently seen, and other saved or organized lists; this may include user-entered text patterns and notes.
- Chat messages and interface state needed for chat search, bookmarks, exports, formatting, translation, message actions, Context Keeper, Storydate, RP State, Memories, research, or related tools.
- User-accessible Personas, bot-editor fields, Lorebooks, Rulebooks, private Lorebook records, creator backups and drafts, snippets, OOC presets, reply instructions, and similar authored content.
- Local saved bot copies, status records, imports, recovery snapshots, research checkpoints, file exports, and diagnostic records.
- SpicyChat page and tab URLs, page types, activity and performance indicators, helper-worker state, and error information relevant to enabled browser or tab-management features.
- User-chosen files, pictures, soundscape audio, article URLs, media URLs, API keys, webhooks, and other values required by configured integrations.
- Creator Tools installation, project, operation, recording, and synthetic test-job identifiers, connection status, progress, and technical diagnostic metadata when the relevant integration is used.
- Account-associated conversation statistics, message and word counts, activity dates, writing statistics, estimated session durations, character and Persona usage, and locally observed generation and interaction statistics.
- Generation metadata, including requested or observed AI models, generation types, durations, outcomes, regenerations, continuations, and usage restriction observations.
- Device idle-state information required for enabled background scanning and maintenance features.

Additional local data may include recommendation profiles, inferred interests and feedback, private chatbot reviews, Persona associations and revisions, scanner progress, native conversation identity and clone evidence, and collection sorting or recovery records. Interests, ratings and Persona associations can be sensitive even when they contain no chat text.

QoL does not intentionally inspect unrelated browsing history. Extra origin access is requested or used for a described feature, not for unrelated tracking.

## 3. Local storage and generated files

Browser builds use extension storage, IndexedDB, and limited session/tab state to keep settings, saved lists, archives, backups, caches, images, bookmarks, notes, and other feature data. The `unlimitedStorage` permission supports larger local-first datasets; it does not itself authorize an upload. GitHub and Creator Tools credentials use dedicated extension-origin IndexedDB storage in supported browser builds. Local research staging records, upload checkpoints and bounded diagnostic delivery queues may persist across browser restarts to support recovery. This storage is not a guarantee of protection against access to a compromised browser profile or device.

On Android, the app and embedded WebView may additionally store app settings, site cookies and sessions, browser caches, tab state, diagnostic logs, and verified downloaded QoL assets locally. Android WebView may allow third-party cookies when required for website authentication. Large Saved Bot Copies and availability records may be stored in IndexedDB instead of one large settings object. This is still local device storage. Locally saved private Lorebook recovery records or other preservation copies may remain available even after the corresponding SpicyChat item changes or disappears, subject to the data actually accessible to the user.

Exports, ZIP files, saved images, chat-research archives, and support reports are saved through the browser or operating system. Those copies remain in their chosen destination until removed by the user or platform. Sensitive service credentials are intended to be excluded from ordinary portable backups and diagnostic reports; users should still review files before sharing them.

## 4. SpicyChat and NextDay AI interactions

QoL operates within SpicyChat and can read information displayed to or otherwise accessible by the signed-in user. Enabled features may also send requests to SpicyChat/NextDay AI pages, authenticated APIs, search infrastructure, and media hosts to perform an action or retrieve information already available to that account.

Examples include saved-bot and creator checks, exact counts, ratings and feedback actions, profile retrieval, chat history, Memory operations, Lorebook/Rulebook management, and creator editing or backup actions. Requests may use the user's existing SpicyChat session as required by the website. Data submitted to SpicyChat remains subject to SpicyChat/NextDay AI's own privacy and retention practices.

QoL does not intentionally bypass inaccessible private definition fields; it uses data available through the relevant user/editor feature path.

## 5. Chats, Memories, and private authored content

Enabled tools may read private chat messages, conversation history, Memories, Persona text, Lorebook or Rulebook content, notes, OOC text, and other personal writing locally to deliver the requested feature. Such information is not automatically transmitted to DragonScript for ordinary browsing or editing.

Memory Manager can collect selected messages or existing native Memories into editable drafts for review. Saving a reviewed draft through the native Memory workflow submits its content to SpicyChat. Consolidation does not automatically delete the original Memories. Context Keeper can process locally available conversation text and saved facts to prepare suggestions and check for similar or changed information.

A manual **Bulk Chat, Memory & Character Research Export** can retrieve conversations, messages, character metadata, and available native Memory records, then create local research/export files and saved research records. These can contain extensive private content, including memory retrieval timestamps where available. The retrieval workflow is user-initiated; downloaded archives are not automatically made public. Where configured, saved records can be staged for GitHub upload and that upload may continue or resume in the background without repeating the original chat retrieval (section 7).

The **Private Lorebook Bridge** and related recovery/archive workflows may keep local copies and, when a user requests a native Lorebook operation, send selected entries to SpicyChat through its authenticated interfaces. A user-selected private SpicyChat Lorebook used for preservation is distinct from public SpicyChat Archive contribution. Private Lorebook content is not automatically submitted to the public Archive service.

### 5.1 Your Stats and local activity statistics

Your Stats provides locally stored, account-associated statistics about the user's SpicyChat activity. Depending on available data and enabled features, these statistics may include:

- Conversation and message counts.
- Estimated word, character, paragraph, and writing statistics.
- Activity calendars, streaks, milestones, and personal records.
- Character and Persona usage.
- Estimated conversation session durations and conversation depth.
- Generation outcomes, regenerations, continuations, recovered generations, and locally estimated usage limits.
- AI model usage and observed generation performance.
- Supported native interaction and creation-operation statistics.

Statistics can be derived from accessible native conversation history, user-selected Research Export files, and locally observed supported operations. Message text may be processed temporarily to calculate statistical information. Your Stats history summaries are designed to retain derived measurements rather than complete message text or message media URLs. Character and Persona metadata may be cached separately for display.

Statistics and operation observations are associated with locally recognized accounts to reduce the risk of mixing data from different SpicyChat accounts. Historical statistics may be incomplete, and estimated measurements do not necessarily represent server-confirmed usage, actual time spent on the website, or complete historical activity.

Your Stats is not a DragonScript-operated analytics or advertising telemetry service. Its statistics are stored locally and are not automatically submitted to DragonScript merely because the feature is enabled. Users may generate and share aggregate statistics exports or activity summaries. Screenshot privacy controls can hide selected identifying information when displaying statistics; users should review exported statistics and screenshots before sharing them.

### 5.2 Shared scanner and QoL For You

QoL For You is an optional personalized discovery feature. The normal native recommendation view remains available. On a fresh supported desktop installation, QoL For You placement defaults to native recommendations and Archive-assisted discovery is off. Existing user settings may be preserved.

When enabled, recommendation profiles can use selected signals including Favorites, Later and opened history, confirmed conversation and user-message counts, bot and creator metadata, names, titles, tags, available public greetings, personalities and scenarios, collections, user-entered interests and exclusions, Persona associations, ratings, review text and feedback. Profiles can be manually configured or suggested using local evidence. A recommendation is an estimate of interest, not a verified personal characteristic. Ranking and profile learning are performed locally.

The shared scanner can retrieve accessible native information for Your Stats, QoL For You, Favorites, collections and public metadata. It can run manually or, where supported and enabled, incrementally or in the background. Deep-history tasks may retrieve actual conversation pages and temporarily process text to calculate derived statistics and verify message identity, speaker, counts, model and other supported evidence. Ordinary scanner summaries and checkpoints are designed to exclude raw private message text and message media URLs. They may retain account-scoped IDs, dates, counts, public metadata and progress. This differs from a deliberately requested chat export, which can retain actual messages. Optional saved Memory counts and similar evidence do not require sharing Memory text.

Current recommendation learning uses interaction/activity evidence and available public bot descriptions; it is not a general semantic analysis service for the user's private conversation content. Disabling a recommendation or scanner task does not necessarily delete its previous records. Private reviews are private local data unless the user exports them or enables a supported private synchronization or backup.

Optional public catalog lookups are a separate network operation: public bot IDs and public search/refinement words may be sent to SpicyChat or Archive to obtain candidates or metadata. Separate profile controls allow learned or user-selected topic words to be used in these searches; these topic searches are off by default on new profiles. Such terms can reveal interests even when no private review or message text is sent. See section 8 for Archive handling.

### 5.3 Persona Library, backups, history and restoration

Supported features can keep local Persona drafts and revisions, names, descriptions, notes, pictures, native IDs and QoL Mini IDs, assignment rules, historical conversation associations, corrections and linked Lorebook information. Local identifiers and saved associations are used to organize Personas without changing native identity merely because a name changes. A manual history correction adjusts QoL's local evidence rather than the native conversation.

Optional automatic Persona backup can discover accessible native Personas, refresh changed copies and preserve a copy before certain user-initiated deletion workflows. These reads use the existing SpicyChat account; QoL does not itself delete a native Persona as part of the backup. Native creation or restoration requires review and a supported SpicyChat operation. Pictures may be loaded from user-selected files or HTTPS image URLs; remote hosts receive the requested URL and ordinary network metadata. Local copies and revisions can remain after the original Persona changes or disappears.

Persona Library and history corrections are local unless the user chooses a portable backup, native operation or separately authorized synchronization. Supported encrypted Persona Library sync has separate consent for sharing avatar data, and received versions can be reviewed before import (section 6.1). Availability differs by platform. An imported or synced Persona copy is not automatically a native SpicyChat Persona.

### 5.4 Export recovery and incremental backups

Chat and research exporters may retain verified local checkpoints, recovered pages, saved ZIP baselines and conversation identifiers to resume interrupted exports, merge parts, detect changed histories or avoid re-exporting unchanged conversations. Unlike the shared statistics scanner, export recovery may contain actual chat messages, Memories and other selected private content. On supported Android builds, a locally stored chat-export journal may be offered with explicit acceptance; it is scoped to the verified account and conversation and is separate from ordinary cloud/list sync. These files and local records are sensitive even before they are exported. Choosing Fresh capture or clearing a checkpoint does not necessarily delete previously downloaded files or backups.

## 6. DragonScript Account & Sync (QoL Cloud)

Account & Sync connects participating devices to `https://syncqol.drache.uk`. When used, the service may receive and retain:

- A QoL account identifier, linked device ID and display name, platform/client version, authentication and authorization metadata, and sync revisions or status.
- Selected settings and feature preferences, along with changed-key and deletion metadata.
- Supported user-selected synchronized list datasets, which can include **Blocked, Favorite, Later, Not Interested, and Opened Chats** records and their associated IDs or other saved metadata.
- Text-based filter or blocked-word preferences when those setting keys are included in the selected synchronization scope.

Devices may choose two-way, upload-only, download-only, or manual settings synchronization and supported category-specific list directions. Available scheduled intervals include approximately 6, 12, or 24 hours; changes may also trigger synchronization after settling. The service uses local device credentials and server-side account/device authentication data to authorize requests.

Ordinary cloud settings and list sync is not an automatic upload destination for full chat histories, bulk research ZIPs, all Saved Bot Copies, local media, raw diagnostic logs, or sensitive third-party keys. Separate encrypted private snapshots may contain selected derived scanner data, recommendation profiles and supported Persona records, including avatars only where separately authorized. Data is transmitted to QoL Cloud when that account and the relevant synchronization options are used. Ordinary sync should not be treated as end-to-end encrypted.

Disconnecting a device removes or stops its local sync access as supported by the controls, but does not necessarily erase its previously synchronized records from the server or other devices.

### 6.1 Optional encrypted private synchronization

Supported builds offer additional, separate private sync options through QoL Cloud. These are not enabled simply by installing QoL:

- **Shared scanner:** selected account-associated usage counts, confirmed Favorites IDs, verified collection names and membership, public bot metadata and inventory progress summaries. Private message text, message media URLs and individual scan checkpoints are not part of the intended shared projection.
- **QoL For You:** recommendation profiles, interests, exclusions, feedback, Persona associations and chatbot ratings or private reviews. Manual transfer and automatic synchronization are separate controls; automatic profile/review sync is off by default.
- **Persona history corrections:** manually corrected conversation-to-Persona associations where separately enabled.
- **Persona Library:** supported local copies, revisions, notes, native links and related metadata where separately enabled; avatar sharing requires additional consent.

Private scanner and supported Persona categories use account/device-scoped controls and a shared passphrase entered on participating devices. Supported desktop private sync uses AES-GCM authenticated encryption with PBKDF2-SHA-256 password derivation; the client encrypts the snapshot before transmission. The desktop browser can retain a non-extractable derived-key input in extension-origin IndexedDB for automatic sync. Supported Android private scanner/For You implementations can use an Android Keystore-backed vault to protect locally retained key material and restrict access to verified account and document contexts. Do not assume each implementation exposes every private category.

The service receives encrypted snapshot contents plus the QoL account/device authentication, pseudonymous account scope, manifest/revision information, salts, initialization vectors, ciphertext sizes and ordinary request metadata needed to deliver the snapshots. A hashed account scope is a pseudonymous identifier, not proof of anonymity. The scoped encryption is distinct from ordinary settings/list sync and from GitHub encryption. Protect your shared passphrase; the service is not intended to recover it for you. Someone with the passphrase or access to an unlocked or compromised device may be able to read private records. Encryption does not prevent deletion, rollback or every metadata inference.

Supported scanner device roles include scan/share, receive-only, both, local-only and disabled. Receive-only is intended to receive eligible encrypted snapshots without originating scanner uploads or initiating private scanner reads for enrichment; disabling a scanner does not necessarily prevent unrelated enabled QoL features from reading native data. Settings/list directions, private scanner roles, and For You choices are separate. Private snapshot downloads are designed not to overwrite unrelated scanner jobs, native lists or independent backups. Conflicts and incomplete snapshots may require review rather than automatic replacement.

Private data can remain locally and on the service after a feature is disabled, a device unlinks, or the passphrase is forgotten. To remove it, use the applicable local and remote controls or contact support about retained service records. A reset of one profile does not automatically erase all reviews, lists, copies or remote backups.

## 7. Experimental GitHub backup and synchronization provider

The **GitHub (experimental)** provider is designed to work directly with GitHub without a DragonScript-hosted backup server or Cloudflare intermediary. It uses the [DragonScript QoL Backup GitHub App](https://github.com/apps/dragongraf-qol-backup).

Where this provider is available in the installed build, the user authorizes GitHub through **Device Flow** and installs/authorizes the GitHub App for a selected repository. Users may choose an existing repository or create a private repository through GitHub. The user chooses which supported data categories to back up, synchronize, or restore.

Depending on those choices and feature support, the GitHub repository may receive complete or incremental copies of QoL settings, selected lists and storage, local organization data, available recovery and backup records, and **full chat-research exports**, including conversations, messages, and Memories. Backups and sync metadata may contain identifiers, timestamps, revision information, and file contents required for restoration or conflict handling. Users should treat complete backups and chat exports as highly sensitive.

GitHub authentication may involve a device authorization code, a GitHub user access token, an expiring refresh token, and repository or installation selection metadata. Access and refresh tokens are stored on the user's device for authorized API requests and renewal; they should not be included in ordinary exports or support logs. GitHub receives authorization requests, repository operations, and stored backup content under GitHub's own policies. DragonScript does not operate an additional backup relay for this provider.

Backup content is encrypted on the device by default using AES-GCM with keys derived from a backup password using PBKDF2. Users can explicitly confirm storing selected supported categories without encryption, including research data. Unencrypted content is readable by anyone with sufficient repository access; encoding is not encryption. Repository metadata, backup configuration and snapshot indexes are not all encrypted. Protect the backup password and repository credentials; encryption does not protect an already compromised local device.

An independently confirmed, disabled-by-default **readable Research Export copy** can also publish already-verified conversation, message, Memory and character records as unencrypted JSON and, for oversized records, unencrypted encoded chunks in the selected private GitHub repository. It has its own readable index and does not change the ordinary encrypted snapshot format or upload credentials. The feature checks repository privacy before each batch and can resume from the verified remote backup without retrieving chat data again from SpicyChat. Anyone with repository access, including authorized third-party research tools, may read the copy without the backup password. Disabling the copy stops future publication; it does not erase previously published files, commits or Git history.

When configured, scheduled backup and research continuation can upload saved records while the browser is running, including after the export dialog is closed or the browser restarts. Uploads use the selected repository and categories, with local checkpoints, retries and verification. Pausing or disconnecting the provider stops its future scheduled work as supported by the controls, but does not remove previously uploaded files.

Available provider modes are:

- **QoL Cloud:** Use the existing DragonScript Account & Sync service for its supported categories.
- **GitHub (experimental):** Use the authorized GitHub repository for supported backup and sync categories.
- **Both:** Use both services for their selected supported categories, with independent revision/conflict safeguards rather than assuming that one copy must blindly overwrite the other.

A GitHub repository marked private is not public, but its owner, authorized collaborators, GitHub, and anyone later given repository access may be able to view the backed-up data. GitHub repository settings and app permissions determine actual access. Users should not choose a public repository for sensitive backups or chat exports. Deleting local QoL data, disconnecting GitHub, or revoking authorization does **not** by itself erase files already saved in the repository. Remove unwanted backups and repository history through GitHub as appropriate.

This experimental provider is not required for basic QoL features. Its availability may vary by installed release and platform.

## 8. Public SpicyChat Archive contribution

When Public Archive contribution is enabled and records are submitted, locally saved bot/status copies or associated metadata may be sent to the DragonScript-operated SpicyChat Archive import service for review and possible public preservation. Contributions may include selected accessible bot/profile information, submission progress/deduplication metadata, and a pseudonymous installation identifier or hash used to recognize repeat submissions.

Public Archive contribution is **not** the same as QoL Cloud sync, private GitHub backup, or a private Lorebook archive. Content accepted into a public archive may become accessible to other people and may not be practically retractable everywhere after publication. Do not contribute records that should remain private.

Archive Blocking Presets and other public Archive catalogs may be fetched from `spicychatarchive.drache.uk` or related public data hosts. Downloading these catalogs does not itself upload the user's personal blocked list. Locally selected presets or matching results are synchronized externally only if a separately supported sync option includes that data.

### 8.1 Public discovery and recommendation lookups

QoL may download public catalogs and request public chatbot metadata, timestamp evidence, public candidate pools, community tags or bounded batches of public chatbot IDs from Archive. External services include the Archive website and data hosts, and the recommendation/import API at `spicychat-archive-import.dragongraf.workers.dev`. Read-only discovery requests are separate from public contributions. A lookup may disclose the requested public ID, tag, creator, keyword, theme, pool or pagination details, as well as connection metadata. Requested IDs or terms may indirectly reflect what a user is browsing or interested in.

When QoL For You's optional Archive assistance and relevant topic-search controls are enabled, the explicit or learned public search words can be sent to the Archive recommendation API. Native public topic searches can similarly send words to SpicyChat's search infrastructure when enabled. Public candidate lookups are designed to omit site credentials and referrers when contacting Archive's recommendation API and reject unexpected private payload fields. The service does not need the user's private chat histories, review contents, complete profile or ranking scores to return public candidates. Recommendations are ranked on-device.

Downloading public data is not consent to publish private content, and the existence of a public-data distribution mirror does not mean that QoL uploads its local profile to that mirror. Public visibility, data coverage and dates can be incomplete; QoL may verify public candidates against native sources.

## 9. DeepL translation

If DeepL translation is enabled, selected message text and, where needed, limited surrounding context are sent directly to DeepL's API using a key supplied by the user. Results may be cached locally. DeepL receives the submitted text under its own terms. The key is intended to remain local and excluded from ordinary backups and diagnostic reports.

## 10. Discord webhooks and alerts

When a user enables and configures followed-creator or new-bot alerts through a Discord webhook, QoL sends the selected alert content directly to that webhook. Discord receives the message and normal request information. A webhook URL is a sensitive credential; it is stored locally and intended to be excluded from ordinary portable backups and support diagnostics.

## 11. User-selected websites, media, and browser AI

The Wiki / Web Lorebook Importer can fetch a user-selected article URL after required host permission is granted. Article fetching is designed to omit cookies/site credentials. The destination website still receives ordinary network information, such as the user's IP address and requested URL. Pasted text can be imported without fetching a website.

User-entered Soundscape or other direct media URLs are loaded from their respective hosts, which receive normal requests. Locally selected media files remain local unless the user exports or shares them.

The Creator Writing Assistant may use a browser-provided built-in language-model API for supported tasks. Browser/vendor handling of that API may differ by browser. QoL does not send that text to a DragonScript-operated AI service for this feature.

## 12. Diagnostics and Inspector compatibility

QoL maintains local diagnostics, feature compatibility information, performance counters, and data-health records. Manually generated support reports may include app/build/browser information, counts, storage information, request outcomes, timing, and sanitized error metadata. They are not automatically sent to DragonScript; the user chooses whether to copy, download, or share them.

Where installed, the separate **SpicyChat Inspector** extension can observe SpicyChat page behavior and receive compatible sanitized QoL diagnostic information. Inspector has its own local recording controls and separate privacy policy. QoL does not automatically upload Inspector captures to its sync service. When the two extensions are explicitly connected, QoL can send allowlisted operation markers to the selected Inspector extension through browser extension messaging. These can include recording and operation identifiers, creation identifiers, operation stages, counts, timings, comparison results, and sanitized error or response classifications. Pending reports may be retained locally for bounded delivery and recovery. Inspector controls its own recording and any authorized transmission to Creator Tools; QoL does not implement a separate direct diagnostic uploader for Inspector recordings.

Diagnostic redaction is best-effort; technical URLs, filenames, identifiers, or errors may still contain sensitive context. Never share unreviewed reports, logs, screenshots, or exports.

### 12.1 Optional SpicyChat Creator Tools connection

Supported builds may connect to the separate DragonScript-operated [SpicyChat Creator Tools](https://spicychat-creatortools.drache.uk/) service when an authorized connection is explicitly configured. Ordinary users do not need a Creator Tools account or connection. Local creation packages can be prepared without connecting.

If used, the service may receive authorized installation/project identifiers, supported capabilities, client version, connection status, operation context and normal request metadata. A separate revocable credential is used, not the user's SpicyChat password or session cookie. The credential is intended to remain in dedicated local storage and excluded from ordinary backups and diagnostics. Where the user authorizes compatible diagnostic sharing through Inspector, that service's own controls and privacy policy apply. Disconnecting locally does not automatically revoke server access or erase records already retained.

## 13. Browser extension and Android platform details

### 13.1 Browser tabs and background activity

Browser features such as Auto-AFK, duplicate-tab protection, tab snapshots, inactive-tab handling, helper workers, and performance protections may process SpicyChat tab metadata, activity timestamps, and page state locally. They are not used to create unrelated browsing profiles. Enabled features may schedule work using browser alarms and may manage or discard SpicyChat tabs according to their settings.

#### 13.1.1 Idle detection and background scanning

Supported browser builds may request the optional `idle` permission for user-enabled background scanning and maintenance. The permission allows QoL to determine whether the device is active, idle, or locked using the browser's idle-state API. QoL does not use this permission to record keystrokes, mouse movements, or unrelated browsing activity.

When Idle Scanning is enabled, QoL may perform bounded background reads after the configured inactivity period (approximately 30 minutes in the reviewed default desktop implementation). Supported operations depend on the selected scanner tasks and can include statistics, usage, Favorites/collection recovery and public metadata. Optional deep history has its own controls. Some manual scanner jobs run without waiting for device inactivity; Android scheduling differs.

Idle scanning uses an existing authenticated SpicyChat tab and verifies that the active account matches the configured account before processing its data. Background work is performed in bounded batches with request pacing, account verification, interruption safeguards, and locally stored recovery checkpoints.

Scanning pauses or stops when the user becomes active, the device is locked, the feature is disabled, the idle permission is revoked, the account changes, or an applicable request failure occurs. In-flight requests may finish before further work stops.

The idle statistics and recovery scanner is designed for reads, not automatic AI generation, chat sending or native list changes. Idle-state information is used locally for scheduling. Requests to SpicyChat remain subject to section 4; separate enabled sync can transfer eligible derived data as described in section 6.1. Other expressly enabled helper workflows may use browser tabs or perform requested native actions.

Users can disable Idle Scanning through QoL settings or revoke the optional `idle` permission through supported browser extension controls.

### 13.2 Android WebView, website accounts, and data storage

The Android companion app is a Flutter application that loads SpicyChat in an embedded Android WebView. It provides native navigation, Android-only settings, optional lightweight chat tabs, file and clipboard support, diagnostics, recovery, and compatibility for supported shared QoL features.

The WebView uses SpicyChat's normal connection and session mechanisms. It may store website cookies (including third-party cookies needed for some login flows), website cache, DOM storage, local/session storage, and other site-managed data. SpicyChat and the relevant authentication providers control their own account login process. The app does not ask users to supply their SpicyChat passwords directly to DragonScript. Normal interactions with SpicyChat, its authentication services, and media providers are subject to those services' policies.

Depending on the feature, the Android app can locally process app preferences, the selected start page, chat-tab/navigation state, supported QoL settings and lists, accessible chat and editor content, native clipboard text, selected import/export files, and technical diagnostics. The app does not scan unrelated device files or upload this information merely because the APK is installed. Some WebView settings allow file/content access needed for app functionality; native document handling uses trusted context checks and Android file-selection or app-private storage mechanisms. App-private storage does not mean every local record is encrypted.

### 13.3 Android permissions and user-initiated access

The Android APK currently declares the following native permissions:

- **Internet (`INTERNET`):** Loads SpicyChat, obtains supported app/QoL updates and public Archive catalogs, and connects to optional services selected by the user.
- **Microphone (`RECORD_AUDIO`):** Supports microphone functionality requested through SpicyChat. The current WebView permission handler verifies a SpicyChat origin and requests Android microphone permission before granting WebView microphone use. The handler restricts microphone requests to eligible foreground SpicyChat contexts; unsupported permission requests are denied. Audio used through a SpicyChat feature is handled by SpicyChat or its providers, not by a DragonScript-operated microphone recording service.
- **Modify audio settings (`MODIFY_AUDIO_SETTINGS`):** Supports compatible media/audio handling.
- **Request package installation (`REQUEST_INSTALL_PACKAGES`):** Allows a supported APK update flow to hand an installation request to Android, subject to Android's installation controls.

File-picking and document-saving workflows ask Android to provide a user-selected document or save destination. Native bridges used for file handling, clipboard and other supported features are restricted to trusted SpicyChat navigation contexts. A user-initiated copy or save operation may include private chat, Persona, Lorebook, backup, or other chosen content. Android's clipboard and files saved outside app-private storage may be accessible to the operating system or other apps according to device permissions and settings; users should protect this content.

### 13.4 Android diagnostics and log retention

The Android wrapper keeps a local persistent rotating diagnostic log to help troubleshoot WebView navigation and loading, renderer stalls/unresponsiveness, recovery, permissions, compatibility problems, and other application errors. Entries may contain timestamps, page URLs, app state, platform/build details, exception messages, and stack traces.

The log resides in app-private support storage and currently rotates after approximately **1 MiB**, retaining one rotated file. Logs are **not automatically uploaded to DragonScript**. Users can copy/export and clear them through the application's available diagnostic controls.

**Native diagnostic logs are not guaranteed to redact every token, URL, identifier, or private detail.** Recent builds apply best-effort redaction when copying or staging log exports, including URL query strings and recognized credential patterns. Underlying rotating log files may contain less-redacted text. Exports may be compressed; compression is not encryption. Users should review logs before sharing them. Clearing the in-app log does not remove copies already exported or sent elsewhere.

The shared QoL support-report system remains separate from the Android native log and uses its own sanitization and reporting controls as described in section 12.

Android may also retain local app-process exit reasons, renderer recovery information, resource and storage measurements, generation/export/scanner progress and numeric diagnostic counters. These observations are for local troubleshooting, not automatic transmission to a crash analytics service. They may appear in a support report.

### 13.5 Android updates, downloaded code, and public catalogs

The Android app can contact GitHub and DragonScript update endpoints to check for compatible QoL assets or app releases. It can download and locally cache supported QoL JavaScript/CSS and associated files after compatibility/integrity checks, retain a previous known-good bundle and an APK-bundled fallback, and use those assets inside the trusted WebView experience. Current automatic QoL update checks are limited to approximately once every **12 hours**, while manual checks may occur sooner. The app may also open Android's installer to complete an APK update when the user initiates it.

This Android-specific update mechanism differs from the packaged-code model of the browser extensions. Update services may receive normal connection information such as IP addresses, request metadata, and access times. The Android app may fetch the public SpicyChat Archive blocking preset manifest and catalog when the supported feature is enabled; this does not itself transmit the user's private blocked list.

### 13.6 Android sync and backup availability

Supported Android builds may use the same optional QoL Cloud account synchronization, experimental GitHub backup provider, or other explicitly enabled integrations described in sections 6–11. Feature availability depends on the APK, active compatible QoL bundle, and platform support. Selecting **Both** may transmit eligible selected data to both QoL Cloud and GitHub; those services retain their data independently. The use of any such provider is optional for ordinary Android browsing. Supported Android private scanner and For You synchronization uses separate consent, account-scoped native checks and receive-only safeguards; availability depends on the active bundle. The Android scanner uses existing verified foreground WebView contexts rather than assuming desktop background-worker parity. Local checkpoint and encrypted synchronization behavior may vary by APK and shared QoL version.

## 14. Permissions and remote assets

Depending on build and feature selection, the browser extension can request local storage, alarms, larger local storage, optional browser `idle` access for user-enabled background scanning and supported Favorites recovery (section 13.1.1), SpicyChat/NextDay AI host access, supported DragonScript endpoints, and feature-specific download, notification, DeepL, wiki/article, Discord, GitHub, or Creator Tools host access. Supported browser builds request Creator Tools and GitHub host access for their respective configured connections. See [`PERMISSIONS.md`](https://github.com/drachescript/spicychat-qol-extension/blob/main/PERMISSIONS.md) for details.

Browser-extension executable logic is packaged with the extension. Fetching a public Archive catalog or calling an API is not the same as executing arbitrary remote extension code. **The Android app differs:** it can download compatible QoL JavaScript/CSS updates from the supported GitHub/DragonScript channels after compatibility and integrity checks (section 13.5). Android-native permissions and their uses are detailed in section 13.3.

### 14.1 External data at a glance

| Destination | What may leave the device | When |
| --- | --- | --- |
| SpicyChat / NextDay AI and its authentication, search and media services | Native requests, account/session data, requested messages or editor content, public search terms and IDs | Native browsing and enabled QoL operations |
| QoL Cloud | Account/device metadata, selected ordinary settings/lists, encrypted private snapshots when selected | Linked and configured sync |
| GitHub | OAuth authorization, repository metadata and selected encrypted or explicitly readable backup content | Authorized backup/sync; Android update requests also contact GitHub |
| SpicyChat Archive and related public data/API hosts | Public IDs, lookup filters or topic words; selected public contribution records and submission metadata | Enabled public lookups or contribution |
| DeepL | Chosen text, optional context and API authorization | Configured translation |
| Discord | Configured alert content and webhook authorization | Enabled webhook alerts |
| User-selected website or media host | Requested URL and normal connection metadata | Article/image/media fetch |
| Creator Tools / Inspector | Authorized connection or operation data and explicitly shared diagnostics | Configured integration or user-controlled sharing |
| Android update services | Public release or asset requests and normal connection metadata | Supported update checks/downloads |

Ordinary network metadata may include IP address, request times, headers or client information. A service may retain connection records for its own operational purposes; this is distinct from centralized QoL feature-usage analytics.

## 15. Retention, deletion, and security

Local QoL data remains on a device until modified or removed through QoL controls, browser/app storage management, platform cleanup, or uninstall behavior. Android WebView cookies and site storage may require separate clearing. Files saved outside extension/app storage, such as documents in Downloads or files given to other apps, must be deleted separately. Clearing an Android diagnostic log does not erase previously exported copies.

Locally stored Your Stats history summaries, generation observations, interaction statistics, account associations, metadata caches, private recommendation profiles and reviews, Persona drafts and revisions, and scanner/export checkpoints may persist across browser or app restarts. Some local records preserve historical data until explicitly cleared. Disabling statistics collection or idle scanning does not necessarily remove previously stored records. Users can manage supported datasets through QoL's available data-management controls or browser extension storage management. Deleting local statistics does not delete the original conversations or other native data held by SpicyChat. Previously exported or separately backed-up copies must be managed independently.

Cloud data, GitHub repository backups, Creator Tools records, Inspector recordings and transfers, SpicyChat-owned information, and public Archive contributions are separate from local copies. Stopping sync or uninstalling QoL does not guarantee deletion from those destinations. Users should manage deletion through the corresponding provider or repository controls; public copies and repository history may require additional action.

Turning off a collection, backup, recommendation, scanner or synchronization feature stops future activity according to its controls; it is not a universal deletion request. Remote record retention, service backups and request logs may have different lifetimes. No fixed server-wide deletion or log-retention deadline is promised here. Contact support for questions about access, correction or deletion of data held by a DragonScript-operated service. Browser/OS backup and device settings can affect persistence of app-private storage; check those settings independently.

QoL does not sell user information, run behavioral advertising, or use personal QoL data for creditworthiness, lending, data-broker profiles, or unrelated ad targeting. The developer has no routine access to local browser-extension or Android app-private storage, but may receive data deliberately sent to a DragonScript-operated feature or provided in a support request.

No browser extension, Android app, local-storage mechanism, cloud sync, GitHub repository, or network connection is perfectly secure. Protect device profiles, repository permissions, tokens, and exported files, especially complete chat or research archives.

## 16. Policy changes and support

We may update this policy when features, permissions, external services, or data practices change. Material changes will update the date above.

Extension source, privacy policy, and issues: https://github.com/drachescript/spicychat-qol-extension

Android source and matching privacy policy: https://github.com/drachescript/spicychat-qol-android

Project website: https://spicychatqol.drache.uk

Discord: https://discord.gg/XTMdWvuVSU

Do not publish passwords, backup encryption passwords, authorization codes, access or refresh tokens, Creator Tools installation credentials, DeepL keys, Discord webhook URLs, private chats, Memories, or unreviewed backup/diagnostic exports in public support channels.
