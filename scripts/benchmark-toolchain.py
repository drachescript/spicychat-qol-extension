"""Compare setup actions and runner-provided Node without accepting a different major."""
import os
from pathlib import Path
import runpy
import subprocess
import time

node = subprocess.check_output(["node", "--version"], text=True).strip()
python = subprocess.check_output(["python3", "--version"], text=True).strip()
mode = os.environ["TOOLCHAIN_SETUP"]
print(f"BENCHMARK toolchain mode={mode} node={node} python={python}", flush=True)
supported = node.startswith("v22.")
with open(os.environ["GITHUB_OUTPUT"], "a") as f:
    f.write(f"supported={str(supported).lower()}\n")
if not supported:
    if mode != "native":
        raise RuntimeError("Setup action did not provide Node 22")
    print("BENCHMARK native not eligible: Node major differs; no validation result claimed", flush=True)
else:
    shared = runpy.run_path("scripts/benchmark-shared-build.py")
    start = time.perf_counter()
    shared["prepare"]()
    shared["build"]("dev")
    shared["verify"]("dev")
    shared["lint"]("dev")
    shared["build"]("stable")
    shared["verify"]("stable")
    shared["lint"]("stable")
    print(f"BENCHMARK toolchain mode={mode} full_seconds={time.perf_counter()-start:.3f} validation=PASS", flush=True)
