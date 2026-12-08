# Experimental Android platform capability contract

This branch is a non-publishing rehearsal. Neither the browser extension manifest nor production Android runtime loads the prototype. Nine feature IDs describe proposed requirements, not installed support. Native handlers must independently enforce trusted origin, account/conversation scope, document identity, request ownership, storage error semantics and protocol version. A successful negotiation fixture is not authorization.

The review workflow runs only after verification of an already published stable release, simulating a future post-publication job. A production integration would pin the Android reusable workflow, pass the exact published tag and resolved source SHA, and run separately from desktop publication so Android failures cannot block or roll back an already published desktop release. Read-only cross-repository analysis is proven; write operations require a separate narrowly scoped Android-owned mechanism. No new secrets, polling, production edits or automatic publication.

Future migration: agree on precise schemas with Android; map native handlers to independently tested capabilities; compare full dependency closure and persisted data behavior; implement trusted native document negotiation; add disposable device tests; preserve existing gates until equivalent evidence is established.
