# RP Intelligence

RP Intelligence is an experimental, account-specific option in Your Stats. It is separate from ordinary statistics and QoL For You.

## Permissions

Open **Your Stats → Overview → RP Intelligence**. Enable the master switch, historical reads and/or live generation observations, at least one message source and the analysis categories you want. The idle scanner requires its own permission. Nothing is enabled automatically.

- Live generation lengths: separately optional; observes only successful native JSON generation receipts, including submitted user text length and chatbot response length under their respective permissions. Alternatives and continuations remain labeled; no claim of acceptance or a complete active message chain.
- Writing style: word, paragraph and sentence counts, approximate length bands, recognizable dialogue, action and pronoun markers.
- Formatting: recognizable action/format markers.
- Fictional theme mentions: a fixed vocabulary of fictional settings and genres.
- OOC: explicitly marked user instruction categories, not instruction text.
- Contextual markers: possible requests, corrections, praise and positive, negative or conflicting fictional-theme signals in explicitly marked OOC clauses. These are simple keyword observations, not semantic judgments.
- Persona association: use a verified native conversation-level association where available. This is not original Persona or per-message attribution.
- Draft suggestions: review and copy generic instructions based on correction categories repeated in at least two sampled conversations.
- Local For You influence: apply only manually reviewed fictional-theme preferences.

## Review

User and chatbot observations are separate. Choose an all-evidence, unknown-Persona or native Persona UUID view, and optionally limit the displayed evidence by activity date. A recent-versus-previous 30-day comparison uses two equal cohorts of active conversations with user theme coverage; it does not establish when individual messages were written. Unknown dates remain unknown. A theme mention is not evidence that someone enjoys that theme. Review tentative explicit signals before acting.

Select Prefer, Soft avoid, Dismiss suggestion or Prefer for 30 days. Global decisions apply to unscoped For You profiles; when Persona influence is enabled, selected native Persona IDs are used for scoped profiles. Conflicting preferences across selected Personas favor soft avoidance. Explicit filters and excludes take priority. RP decisions are never used in Archive queries or private For You sync. Draft instructions require manual copying and do not modify any native content.

## Coverage

Existing historical reads provide the input. No additional native requests are made by RP Intelligence. An existing unchanged statistics snapshot can be reused without fetching messages; select **Recheck even current, unchanged histories** when a historical re-read is wanted. A resumed durable history scan can resume its separate bounded analysis stage while its identity, settings revision and first page match. A settings change or incompatible stage may require a fresh read to collect a new sample.

Up to 600 distinct eligible records are sampled per conversation, with 12,000 characters inspected per record. The newest 500 completed conversation observations are kept by default; choose 25–1,000 and an optional age limit in days. Retention is applied on Save or successful collection, not by a background timer. Unknown observation dates are not invented. Known explicit clone conversations, known automated-test bot names, alternative replies and excluded IDs are skipped. Unidentified clones and unsupported instruction forms can still affect coverage. The sample is not a full transcript. Counts are conversation-level and do not establish independent user preferences or message-level Persona associations.

## Privacy and management

No message text, excerpts or open-ended inferred personal traits are stored. Analysis retains numeric counts, fixed category names and native conversation/bot identities, plus optional conversation-level Persona IDs and activity dates. The temporary local stage retains bounded sampled message identities for restart deduplication. No private evidence is sent to Archive, Cloud Sync or external AI services.

Permissions and exclusions are saved per account. Saving exclusions removes matching observations; turning individual role/category switches off removes corresponding derived fields. Turning off Persona association removes retained Persona IDs, not explicitly reviewed decisions. Turning the master switch off stops future analysis. Clear observations while retaining preferences, or disable and delete both observations and reviewed preferences. Future scans can rebuild observations when permission remains enabled.

Export observations only when you intend to inspect or share a private derived file. Restore reviewed preferences from such a backup without restoring evidence or enabling permissions. Current decisions are retained, conflicting account identifiers are rejected, and legacy backups without account identifiers require confirmation. Review imported decisions and save to apply.

## Targeted reanalysis and diagnostics

Choose a retained observation, or paste an exact chat link with verified local native history, then choose **Reanalyse selected conversation**. An independently optional **RP review** chat-header shortcut opens this review with the current single-chat link prefilled. Opening it never starts reanalysis automatically; the account and saved conversation are checked before a permitted reread. This uses the existing account-pinned native reader and normal statistics checkpoints, but keeps an independent targeted checkpoint and analysis stage. Pause and resume the same conversation. Replacing a different paused target requires confirmation. The main scanner checkpoint remains independent. If the target's analysis settings changed or the analysis stage is missing, its own checkpoint is restarted. Receive-only devices are not allowed to start this target read.

The existing history scanner also rechecks native mutation receipts incrementally when its history task is enabled. RP analysis reuses those reads under its separate permissions; it does not initiate background requests. The independent live length observer reuses native generation receipts without fetching history. The newest eligible bounded sample replaces the prior observation rather than double-counting it.

Draft suggestions can be prepared as general RP instructions, Persona notes, Rulebook instructions, or Memory/Lorebook review checklists. They contain generic guidance derived from repeated explicit correction categories, never inferred story facts or automatically modified native content.

The existing Inspector tracing path receives numeric analysis completion/failure, cancellation, sample count, retained record count, page reuse, checkpoint cost and duration. No conversation IDs, Persona IDs, content, or RP preference labels are in the diagnostics. This marker is distinct from shared-scanner request timings. Native and Inspector live verification remains necessary.

## Current limits

Contextual markers are conservative keyword observations, not an interpretation of intent or satisfaction. Negation and multiple themes can still be misread. Contrast-clause splitting improves explicit OOC signals, but general semantic understanding and message-level preference attribution remain unavailable. Live observations cover supported successful JSON generations only; streamed replies, failed requests, edits and greetings are not guaranteed to have a receipt. No automatic changes to chats, Personas, Memories, Rulebooks or Lorebooks. Native authenticated and physical Android verification remains necessary.

## Live lengths and chat assistance

Enable **Observe confirmed live generation lengths** under RP Intelligence and enable writing style and at least one message source. A verified cached account and current native request scope are required; reconnect Your Stats if no receipts appear. Native JSON generation requests already sent by the user are observed; there are no extra history requests. Submitted text is measured before its successful generation response, not confirmed as an active user message. Chatbot alternatives are not treated as accepted messages. Live word counts are estimates based on up to 12,000 characters and are separate from historical observations, never added to their counts or used to learn preferences. No raw text is retained. Live evidence follows the account's retention limit and permissions. Clearing or deleting RP evidence also clears this data.

Enable **Show local RP instruction assistant in single chats** in Chat Tools and **Draft suggestions** in RP Intelligence to open a small in-chat review. It requires a saved observation for the exact conversation and at least two explicit correction markers in a category. It prepares editable generic instructions; copying is manual, no native send or content update occurs. This is independent of the existing RP review shortcut.

## Context interpretation and historical evidence (v0.3.37)

Explicit marked user instructions are separated into clauses. Contrasts, direct negation, reported speech, quoted examples, questions, double negation, comparative alternatives, and clearly scene-specific wording are handled conservatively. Ambiguous evidence is not a positive or negative preference. Routine instructions are distinguished from explicit correction cues. Relationship development, scene transitions, pacing and character consistency are bounded narrative cue mentions under the existing optional pattern permission, not inferred consent or accepted outcome labels. Historical evidence produced by the older algorithm is preserved; incomplete stages are not mixed with the new analysis version. Targeted reanalysis remains available.

Native generation receipts remain provisional numeric observations, not accepted story events. Unknown stream formats, edits, greeting/alternative acceptance and corrections that cannot be verified remain uncovered; no extra generation request wrapper or remote analysis has been introduced.
