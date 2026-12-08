"""Paired validation benchmarks; no publication or cached source outputs."""
from concurrent.futures import ThreadPoolExecutor
import json
import copy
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

def findings(report):
    # Compare the complete diagnostic records, not only their totals.
    result = {"summary": report["summary"], "count": report["count"]}
    for key in ("errors", "warnings", "notices"):
        assert isinstance(report[key], list), (key, report)
        assert report["summary"][key] == len(report[key]), (key, report)
        result[key] = sorted(report[key], key=lambda value: json.dumps(value, sort_keys=True))
    assert result["count"] == sum(len(result[key]) for key in ("errors", "warnings", "notices")), report
    return result

def report_differences(reference, candidate, path=""):
    if isinstance(reference, dict) and isinstance(candidate, dict):
        for key in sorted(reference.keys() | candidate.keys()):
            if key not in reference or key not in candidate:
                print(f"BENCHMARK report-difference field={path}/{key} missing", flush=True)
            else:
                report_differences(reference[key], candidate[key], path + "/" + key)
    elif reference != candidate:
        print(f"BENCHMARK report-difference field={path} reference={json.dumps(reference, sort_keys=True)} candidate={json.dumps(candidate, sort_keys=True)}", flush=True)

def canonical_report(report):
    result = copy.deepcopy(report)
    findings(result)
    for key in ("errors", "warnings", "notices"):
        result[key] = sorted(result[key], key=lambda value: json.dumps(value, sort_keys=True))
    # The linter enumerates this unordered collection concurrently.
    metadata = result.get("metadata")
    if isinstance(metadata, dict) and "unknownMinifiedFiles" in metadata:
        values = metadata["unknownMinifiedFiles"]
        assert isinstance(values, list) and all(isinstance(value, str) for value in values)
        metadata["unknownMinifiedFiles"] = sorted(values)
    return result

def run_lint(command, source, env, expected_success):
    # Redirect stdout to a regular file, avoiding Node's async pipe writes
    # being cut short when the CLI exits with a validation error.
    with tempfile.TemporaryFile(mode="w+b") as output:
        result = subprocess.run(command + ["lint", "--source-dir", str(source), "--output", "json"],
                                env=env, stdout=output, stderr=subprocess.PIPE)
        output.seek(0)
        raw = output.read()
    print(f"BENCHMARK lint-output bytes={len(raw)} exit={result.returncode}", flush=True)
    try:
        report = json.loads(raw)
    except ValueError as exc:
        raise AssertionError(f"Invalid lint JSON ({len(raw)} bytes), exit={result.returncode}; stderr={result.stderr[-2000:]!r}") from exc
    assert (result.returncode == 0) == expected_success, (result.returncode, report["summary"])
    assert (report["summary"]["errors"] == 0) == expected_success, report["summary"]
    findings(report)
    return report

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
            report = run_lint(commands[mode], tmp, env, True)
            print(f"BENCHMARK lint-mode={mode} version={version} seconds={time.perf_counter()-start:.3f} summary={json.dumps(report['summary'],sort_keys=True)}", flush=True)
            if mode == order[0]:
                reference = report
            else:
                report_differences(reference, report)
                assert canonical_report(report) == canonical_report(reference), (mode, "lint report content mismatch")
                # Metadata equivalence is tracked separately; do not silently
                # treat the complete reports as equal.
                print(f"BENCHMARK report-exact-equal mode={mode} equal={report == reference}", flush=True)
        # A minimal separate extension isolates malformed-manifest handling
        # from the hundreds of follow-on errors of a damaged Full package.
        with tempfile.TemporaryDirectory(prefix="qol-invalid-manifest-") as fixture:
            manifest = Path(fixture) / "manifest.json"
            manifest.write_text("{invalid json", encoding="utf-8")
            for mode in order:
                report = run_lint(commands[mode], fixture, env, False)
                if mode == order[0]:
                    negative_reference = report
                else:
                    report_differences(negative_reference, report)
                    assert canonical_report(report) == canonical_report(negative_reference), (mode, "negative report content mismatch")
                print(f"BENCHMARK negative-lint mode={mode} PASS", flush=True)
        # Also reject the original full package with only its manifest damaged.
        # Require the real complete JSON diagnostics; no fallback or skipped check.
        manifest = Path(tmp) / "manifest.json"
        original = manifest.read_bytes()
        try:
            manifest.write_text("{invalid json", encoding="utf-8")
            for mode in order:
                report = run_lint(commands[mode], tmp, env, False)
                if mode == order[0]:
                    full_negative_reference = report
                else:
                    assert canonical_report(report) == canonical_report(full_negative_reference), (mode, "full negative report mismatch")
                print(f"BENCHMARK full-negative-lint mode={mode} PASS", flush=True)
        finally:
            manifest.write_bytes(original)

if __name__ == "__main__":
    {"syntax": syntax, "lint": lint}[sys.argv[1]]()
