# Local chat summary rules (v1)

Summarize Chat is opt-in, extractive, and English-oriented. It uses the ordinary verified history reader and streams large saved checkpoints in page batches. No model, outside inference service, automatic memory edits, or automatic prompt insertion is involved.

## Rule development

- Preserve speaker attribution and message order. Excerpts are candidates, not facts. Never infer a user's personality, weaknesses, health, or intentions from an NPC's statement.
- Skip explicitly identified off-branch replies. Refuse incomplete, changed or unordered captures rather than guessing the active history.
- Keep OOC/directives separate; include only when selected. Downweight speculative language, historical callbacks, and repetitive reflective phrases. Prioritize direct actions, explicit agreements, introductions and relationship mentions. Preserve negation and surrounding text in each excerpt; long excerpts are visibly truncated.
- Suppress exact and highly similar excerpts, not the original chat. Balance candidates across the timeline and reserve space for recent scene excerpts. Exclude mechanical numbered Counter test messages.
- Keep candidate storage bounded. Yield periodically; cancellation leaves the existing history checkpoint intact.
- Incremental mode stores only a bounded, account-and-conversation-scoped boundary ID and text fingerprint in tab memory. No summary text is persisted. It detects a missing or edited boundary, not arbitrary earlier edits; use Entire conversation after earlier revisions. Reloading clears the boundary.

## Refinement with exported chats

Use local export fixtures to compare selected excerpts with manually reviewed expected events and facts. Add targeted keyword/phrase rules and counterexamples for missed events, misleading NPC assumptions, hypothetical plans, negated agreements, repetitive narration and mixed OOC. Keep private excerpts out of shipped rules, tests, docs and diagnostic logs. Do not claim that keyword matches understand plot or establish objective facts. Review outputs before sending to any model or adding to memories.

Initial offline fixtures: a 28-row roleplay export and a 184,302-row mechanical Counter export; synthetic branch, cancellation, scope, deduplication and boundary cases. Live browser/Android verification and broader language/story coverage remain outstanding.
