# v0.3.9 Speed mode and swipe layout – regression handoff

- All-chat messages-only Speed snapshot uses existing verified native session, separate account-hashed database, exhaustive bot/per-bot discovery and original history paging and post-request minimum spacing. No Memory, character definition, linked-book, story derivation or GitHub staging. New runs after completion rediscover the account; interrupted runs use the saved catalog and continue after last verified part. Up to 100 conversations per part. Keep earlier parts for a complete snapshot. Full Research and GitHub backups untouched.
- Minimal conversation metadata and native message records (including sender IDs and alternatives when returned) retain the Stats ZIP format. Large individual conversations exceeding a 290 MB target part stop safely; full Research remains available.
- Native first/last buttons reused when visible; QoL First retained where older history can be loaded, Stop remains available. Number control sits outside fixed native edge; scoped CSS permits wrapping.
- Actual model showcase inspected: 25 native model rows. Existing dynamic detection works. Persona confirmation behavior retained.

## Validation and limitations
265 previous isolated contract assertions, 54 new Speed contract assertions, 15 new Chromium layout/model checks, 27 existing Persona/popup browser checks passed. Changed JavaScript files pass syntax checks. Local verification ZIP contains 463 runtime files.

Seven previous v0.3.9 incremental ZIPs reviewed; all 43 previously changed runtime files remain present and match their latest versions except three modified again here. Source-only build/features/daily-message-limit.json and PRIVACY.md were in prior patches but are not in runtime ZIPs. This patch does not overwrite them.

No actual native API or GitHub publication executed. Live Firefox full-history retrieval, complete Group Chat API-only speaker attribution, original device-token rejection, native PNG import verification, comparable performance recordings and overnight full/Speed export remain unverified. Speed mode retains available native message semantics, not server-deleted content. Fixed discovery catalog is not an atomic snapshot; chats changed after discovery may require another completed Speed run.

Fixtures contain synthetic records, no saved chat content or credentials. Browser fixture is offline. No production test hooks. No full package distributed.
