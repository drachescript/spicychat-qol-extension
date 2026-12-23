# Feature options

QoL's optional features are controlled by Settings. Use Find a feature to locate the relevant option; turning off a shortcut does not turn off the underlying action or erase saved data.

## v0.3.34 additions

| Option | What it controls |
| --- | --- |
| Rulebook card links | Native Rulebook card links for opening in another tab. |
| Public Personality filter shortcut | Adds a shortcut inside the native Features filter; the actual Personality filter has its own option. |
| Discover tag filter shortcut | Adds a link to the blocked-tag settings. |
| Remember browsed chatbot metadata | Passive local public card and profile metadata discovery. Manual recovery and scanner tasks remain separate. |
| Alphabetical listing sorting | The loaded-card sort selector and automatic reapplication of that order. |
| Mobile listing layout repair | Narrow-screen listing overflow correction. |
| Mobile chat layout adjustments | Mobile composer and message-edit layout corrections. |
| Lorebook keyword layout | Keeps the native Clear all tags button on the right. |
| Manual listing refill | Button for on-demand refill without automatic refill. |
| Main site footer customization | Individual native footer section visibility options. |

Newly exposed switches default off; settings that already existed keep their saved values. Existing sorting choices and cached metadata are not deleted. The public Lorebook chat header and Image Settings shortcuts have separate options.

## Settings compatibility

The historical boolean/nullable defaults were checked against the static Options form and feature panels (608 entries; 599 have matching control identifiers). The remaining keys are compatibility fields, including the old Dislike setting (controlled by Quick Dislike), the pre-history-mode export setting, the legacy chat color setting, retired card token fields, and retired chat/list shortcuts. They are not new features and should not acquire nonfunctional controls. Keep existing values for migration and backup compatibility.

Manual tools such as backup/import, support reports, data cleanup and the Settings search remain available on demand. Shared account validation, persistence, runtime recovery, browser compatibility and safeguards are not independent user-facing automation. Settings controls for an omitted build feature must not overwrite its preserved values.

## Validation

Package and source regression checks do not establish authenticated-site behavior. Mobile styling, cross-device settings sync, and simultaneous operation with other extensions still need live checks. On Android, previously automatic layout corrections now require their respective options to be enabled.
