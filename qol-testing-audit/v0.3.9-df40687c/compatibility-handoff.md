# Compatibility handoff

- Linked devices: simulate 401/403, timeout, empty list, account switch, callback-only Firefox transport; confirm stale device controls cannot unlink, no automatic credential changes. Backend token validity requires separate live service investigation.
- Group chats: test both route shapes, normal top-bar Export/Copy, Mini Panel, visible group profile export and member chips. Verify exact message IDs against mounted speakers; API-only unknown speakers are labeled rather than guessed. Older checkpoints are not rewritten. Full native author mapping and Bulk Research group metadata need captured authenticated response shapes.
- Previous Firefox bridge/popup and native PNG import fixes retained. No browser or live service was used for new isolated tests.
- Small-account limit: previous 19-of-50 simulation passed; run against native pagination with empty and short accounts.
