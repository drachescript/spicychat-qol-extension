# QoL v0.3.9 Speed mode inventory

Baseline ZIP SHA-256: `3dfa5e57b98c8bfc6daed9e1e9471c8b94a3e305f5e126827385028d5b0a57bf`. Local verification ZIP SHA-256: `df40687ca87250d60c99543e939b98c1bcd40baefdb889be21fe68b002832c44` (not distributed). Five runtime files changed. 463 Chrome runtime files. See speed-mode-handoff.md. Earlier audit snapshots remain intact.

Run `node speed-mode-contracts.test.cjs /path/to/runtime`, `python swipe-model-browser.test.py /path/to/runtime`, and retained tests in the isolated external runner. Regenerate using `node generate-inventory.cjs /path/to/runtime /path/to/inventory` and `python build-audit.py /path/to/runtime`.
