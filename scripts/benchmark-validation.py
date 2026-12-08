"""Paired validation benchmarks; no publication or cached source outputs."""
from concurrent.futures import ThreadPoolExecutor
import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import time
import zipfile

def syntax():
    manifest = json.loads(Path("manifest.json").read_text(encoding="utf-8"))
    modules = json.loads(Path("build/modules.json").read_text(encoding="utf-8"))
    files = {"background-entry.js", "background.js", "options.js", "popup.js", "shared/sync-service.js", "popup/popup-version.js"}
    for section in ("background", "options"):
        files.update(rel for rel in modules.get("runtimeAssets", {}).get(section, {}).get("required", []) if rel.endswith(".js"))

    for content_script in manifest.get("content_scripts", []):
        files.update(content_script.get("js", []))

    for entry in manifest.get("web_accessible_resources", []):
        for rel in entry.get("resources", []):
            if rel.endswith(".js") and "*" not in rel:
                files.add(rel)

    missing = [rel for rel in sorted(files) if not Path(rel).is_file()]
    if missing:
        raise SystemExit("Runtime JS files are missing:\n  " + "\n  ".join(missing))


    def check(rel):
        subprocess.run(["node", "--check", str(rel)], check=True)
    def validate(paths, workers):
        if workers == 1:
            for rel in paths:
                check(rel)
        else:
            with ThreadPoolExecutor(max_workers=workers) as pool:
                list(pool.map(check, paths))
    order = [1, 2, 4, 8]
    if os.environ["BENCHMARK_TRIAL"] == "reverse":
        order.reverse()
    for workers in order:
        start = time.perf_counter()
        validate(sorted(files), workers)
        print(f"BENCHMARK paired-syntax workers={workers} files={len(files)} seconds={time.perf_counter()-start:.3f}", flush=True)
    with tempfile.TemporaryDirectory() as tmp:
        bad = Path(tmp) / "invalid.js"
        bad.write_text("const = ;\n", encoding="utf-8")
        for workers in order:
            try:
                validate([sorted(files)[0], bad], workers)
            except subprocess.CalledProcessError:
                print(f"BENCHMARK negative-syntax workers={workers} PASS", flush=True)
            else:
                raise AssertionError(f"Invalid JS accepted with {workers} workers")

def lint():
    cache = Path(os.environ["RUNNER_TEMP"]) / "qol-benchmark-npm"
    env = dict(os.environ, npm_config_cache=str(cache))
    installs = sorted(cache.glob("_npx/*/node_modules/web-ext/package.json"))
    assert len(installs) == 1, installs
    package = json.loads(installs[0].read_text())
    version = package["version"]
    binary = installs[0].parent / package["bin"]["web-ext"]
    assert binary.is_file(), binary
    print(f"BENCHMARK web-ext version={version}", flush=True)
    with tempfile.TemporaryDirectory() as tmp:
        with zipfile.ZipFile("dist/spicychat-qol-dev-firefox.zip") as archive:
            archive.extractall(tmp)
        commands = {
            "online": ["npx", "--yes", f"web-ext@{version}"],
            "offline": ["npx", "--offline", "--yes", f"web-ext@{version}"],
            "direct": ["node", str(binary)],
        }
        # The installed executable is exactly the same resolved package as the cold control.
        order = list(commands)
        if os.environ["BENCHMARK_TRIAL"] == "reverse":
            order.reverse()
        for mode in order:
            start = time.perf_counter()
            result = subprocess.run(commands[mode] + ["lint", "--source-dir", tmp, "--output", "json"], env=env, check=True, capture_output=True, text=True)
            report = json.loads(result.stdout)
            assert report["summary"]["errors"] == 0, report
            print(f"BENCHMARK lint-mode={mode} version={version} seconds={time.perf_counter()-start:.3f} summary={json.dumps(report['summary'],sort_keys=True)}", flush=True)
            if mode == order[0]:
                reference = report
            else:
                assert report == reference, (mode, "lint report mismatch")
        manifest = Path(tmp) / "manifest.json"
        original = manifest.read_bytes()
        manifest.write_text("{invalid json", encoding="utf-8")
        try:
            for mode in order:
                result = subprocess.run(commands[mode] + ["lint", "--source-dir", tmp, "--output", "json"], env=env, capture_output=True, text=True)
                assert result.returncode != 0, (mode, "invalid manifest accepted")
                print(f"BENCHMARK negative-lint mode={mode} PASS", flush=True)
        finally:
            manifest.write_bytes(original)

if __name__ == "__main__":
    {"syntax": syntax, "lint": lint}[sys.argv[1]]()
