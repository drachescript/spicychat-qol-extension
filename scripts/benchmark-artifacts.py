"""Synthetic transport fixture, never an actual extension archive."""
import hashlib
import os
from pathlib import Path
import random
import sys

root = Path(os.environ["RUNNER_TEMP"])
source = root / "qol-transport-source"
restored = root / "qol-transport-restored"
names = ("synthetic-chrome.bin", "synthetic-firefox.bin")
if sys.argv[1] == "create":
    source.mkdir()
    rng = random.Random(601)
    for name in names:
        (source / name).write_bytes(rng.randbytes(3158500))
    print("BENCHMARK synthetic bytes=6317000", flush=True)
else:
    assert sorted(p.name for p in restored.iterdir()) == sorted(names)
    for name in names:
        a = hashlib.sha256((source / name).read_bytes()).hexdigest()
        b = hashlib.sha256((restored / name).read_bytes()).hexdigest()
        assert a == b, name
    print("BENCHMARK synthetic transport checksum PASS", flush=True)
