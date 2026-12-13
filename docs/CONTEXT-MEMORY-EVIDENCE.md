# Context, generation details and saved Memories

## Context meter

Find the context meter and warning in Writing & Generation. The meter can show a percentage, token count, bar or icon, with separate desktop/mobile visibility, placement and yellow/red thresholds. Click it for the available details. The warning can be enabled separately from the meter.

The meter shows the last captured prompt usage and response reserve where available, not the exact context of the next reply. The native context limit is a capacity, not a token usage value. If the captured limit and current native capacity disagree, the percentage is suppressed. Manual capacity is a fallback. The sampled history estimate is not added to the captured prompt. Unknown values stay unknown.

## Saved Memories

Enable the saved Memory indicator separately from the context meter. It shows the last successful retrieved count; click refresh to request a new count. With only the indicator enabled, there is no automatic Memory polling. If the Memory quality probe is also enabled, its normal checks update the count. Estimated text tokens are separate from model context. Native storage capacity and the Memories recalled for a particular reply are not currently available.

The reader follows the conversation-scoped `last_id` cursor in pages of 50, stopping at a short page or its safety limit. Failed or incomplete reads do not replace the last complete comparison. Changes are calculated between successful complete reads, not individual pages.

## Generation details

Requested model, response engine, server model and actual model are separate fields. The actual model is only shown as known if explicitly reported. A current model selection must not be used to label older messages. Toolkit compatibility avoids repeating the same visible information.

## Typing and queues

Typing while the AI responds only affects recognized chat draft fields. It does not unlock native generation buttons, dialogs or quota restrictions. Continue Queue and Auto IMG do not run over each other. Group image generation still needs native participant selection.

## Source files

- `content/generation-metadata.js` and `content/generation-metadata-loader.js`: message details and context meter.
- `content/native-memory-probe.js` and `background/features/background-native-memory-probe.js`: saved Memory reads and indicator.
- `content/composer-control.js`: draft controls and queue coordination.
- `settings/feature-panels/generation-metadata.js` and `settings/feature-panels/native-memory-probe.js`: settings.

See [Shared capabilities](SHARED-CAPABILITIES.md#saved-memories) for the Memory probe response and [Research Export](RESEARCH-EXPORT-FORMAT.md#generation-metadata) for exported generation metadata.
