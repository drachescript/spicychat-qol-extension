# QoL developer documentation

Full QoL is the main project. Its functionality, native compatibility, reliability and performance come first. Custom/Lite packages adapt to the main implementation. These files are source documentation, not runtime dependencies or user-facing release notes.

- [Shared runtime maintenance](SHARED-RUNTIME.md) — shared helpers, lifecycle and support diagnostics.
- [Research Export format and evidence](RESEARCH-EXPORT-FORMAT.md) — compatibility and evidence semantics for existing export readers.

Keep the changelog focused on user-visible changes. Do not add centralized usage telemetry.

## Current community context

Survey update #4 (8 voluntary responses, 7 active QoL users): satisfaction 4.14/5; configuration 3.29/5. Six users reported much better performance, one no noticeable difference. Prior Orion mobile feedback remains relevant. The most enabled categories include generation details/usage (6/7), Memory Packs (5/7), and exports, token optimizer, Later, bot organization, followed creators and Persona Organizer (4/7 each). The latest response emphasized Persona categories and relied on Context Keeper and Storydate/RP State Tracker. Treat this as supplementary, not representative evidence. Existing priorities remain chat folders, Settings discovery, model provenance, performance, Lorebooks and Discovery Beta. No duplicate tasks or telemetry.

## Native compatibility, December 9

Group images require native participant selection. Automated image clicks are restricted to verified single-bot chats; manual IMG now uses the native control. The finite image queue is experimental: it only repeats on new loaded native message-image evidence within the same reply, stops on uncertainty, and never automatically confirms a selector. No additional native requests or generations are needed for compatibility fixtures. Native Group Lorebooks are participant-specific; local recall is suspended for recognized group headers pending participant-aware evidence. Do not infer individual attachments from a shared conversation. Existing native Memories, Rulebook and Lorebook semantics and exports remain intact.

Live follow-up: actual image completion and selector DOM, Android composer and cover dialogs, guest public Lorebooks, Discovery Beta cards, native context-limit indicator, Toolkit coexistence, and historical model evidence. Do not remove native-compatibility workarounds until verified.
