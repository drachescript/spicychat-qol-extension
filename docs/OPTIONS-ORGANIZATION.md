# Options layout and settings

## Layout profiles

The layout editor changes the presentation of Settings, not the underlying feature switches. Existing control IDs, legacy control/advanced navigation aliases and original-page backup scopes remain in place. General has a shortcut to layout Loadouts.

Profiles are stored locally in `dsqOptionsLayoutProfilesV1` (schema 1). Layout-only export/import handles presentation metadata. General backups can also include layouts.

Layout profiles may contain `customPages: [{id,name,sections}]` (up to 12 pages, 40 section shortcuts per page). Existing schema 1 profiles without this field remain valid. Custom pages can be selected as the landing page. They link to the original sections, including lazy panels, rather than relocating or cloning live controls. General and layout-only backups retain the new field. Layouts are still local presentation data; no account-sync keys or server behavior have been added.

Layout visibility and presentation must not change feature enablement. Custom pages use shortcuts so the original page still owns control initialization. Cloud sync of layouts and actual movement of controls between pages are not supported by this design.

## Diagnostics controls

Quick diagnostics includes the privacy option, Download all support info, Clear support history and Recheck refreshed SpicyChat tab. Other diagnostic controls are in Performance. See [Inspector diagnostics](INSPECTOR-DIAGNOSTIC-CONTRACT.md) for the runtime measurements.

## Chat keyboard shortcuts

Keyboard shortcuts use `enableChatKeyboardShortcuts` (off by default) and `chatKeyboardShortcuts` (JSON action-to-key mapping). Native controls must be unique, visible and actionable. Right arrow at final alternative requires explicit native version evidence. No direct generation API calls. Some actions require the corresponding native/QoL control to be visible. Browser/OS-reserved key chords may not reach the page.

## Testing

Check clean installs and existing preferences, old deep links, deferred panels, custom landing pages, layout backup/import and scoped settings backup/sync. Verify that layout changes leave actual feature settings unchanged. Test mobile navigation and native reply controls separately. Full, Lite and Custom package checks are covered in [Lite packaging](LITE-ISOLATION.md).
