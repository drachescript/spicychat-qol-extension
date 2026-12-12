# Options organization (v0.3.23)

Baseline: local v0.3.23 Chrome (2) plus Settings & Compatibility Cleanup. GitHub main checked at 09eece56da2fb8c1cb5b49544185e23010e5418c (published 0.3.22, older than local development).

Existing control IDs and functional settings remain authoritative. Legacy control/advanced navigation aliases and original-page backup scopes are retained. Layout profiles use local `dsqOptionsLayoutProfilesV1` schema 1, separate from functional settings. Export/import only operates on presentation metadata. General contains layout shortcut Loadouts; no pre-existing functional Loadouts feature was found in the baseline. Quick diagnostics retains the privacy option, Download all support info, Clear support history and Recheck refreshed SpicyChat tab. Other diagnostic controls are in Performance.

Keyboard shortcuts use `enableChatKeyboardShortcuts` (off by default) and `chatKeyboardShortcuts` (JSON action-to-key mapping). Native controls must be unique, visible and actionable. Right arrow at final alternative requires explicit native version evidence. No direct generation API calls. Some actions require the corresponding native/QoL control to be visible. Browser/OS-reserved key chords may not reach the page.

Route reporting is document-local, retains up to 12 visits, uses a redacted route family, visit sequence and reset counter. Browser long-task overlap is not attribution. Awaited card and archive timings are wall time. Android pacing does not enable desktop suspension.

## Community feedback #5
Nine survey responses, eight active users; satisfaction 4.13/5, configuration ease 3.13/5. Seven report much better performance, one no noticeable difference. Most used: model tools (6/8), Memory tools (6/8), Persona Organizer (5/8). New respondent requests easier navigation and explanations, native Memory JSON import and Favorites search/sort. Keep these as demand evidence for existing work; no central telemetry or separate duplicate guide.

## Follow-up verification
Offline DOM fixtures and syntax tests do not establish live Android/desktop compatibility, actual latency improvement, or complete migration of dynamic panels. Test clean installation and upgraded preferences, all lazy panels, old deep links, scoped backup/sync, real native reply controls and Full/Lite/Custom builds. Layout profile integration into full backup/sync, arbitrary cross-page section moves, custom pages, per-section hiding, Basic/Advanced modes, comprehensive description/dependency review and full desktop/mobile layout profile support remain open. Do not claim full completion of the original 32-section proposal.
