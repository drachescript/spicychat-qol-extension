"""Read-only release decision simulation and same-run lint evidence audit."""
import contextlib
import hashlib
import io
import json
import os
from pathlib import Path
import runpy
import subprocess
import sys
import tempfile
import time
from unittest.mock import patch
import zipfile

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from scripts.release_version import new_release_allowed

RELEASE = "import json\nimport os\nimport re\nimport subprocess\nfrom pathlib import Path\n\nmode = os.environ[\"MODE\"]\nfrom scripts.release_version import validate_source, tag_parts, new_release_allowed\nversion = validate_source()\n\ntag = f\"v{version}\"\npublish = True\nreason = \"\"\n\nif mode == \"manual\":\n    requested = os.environ.get(\"REQUESTED_VERSION\", \"\").strip()\n    requested = requested[1:] if requested.startswith(\"v\") else requested\n    if requested != version:\n        raise SystemExit(\n            f\"Requested release {requested!r} does not match manifest version {version}.\"\n        )\n\nelif mode == \"tag\":\n    event_tag = os.environ.get(\"EVENT_TAG\", \"\").strip()\n    if event_tag != tag:\n        raise SystemExit(\n            f\"Pushed tag {event_tag!r} does not match manifest version {version} ({tag}).\"\n        )\n\nelif mode == \"auto\":\n    # Only the newest main commit is allowed to auto-release. If a newer\n    # push arrived while the dev build was running, that newer build gets\n    # the chance instead.\n    subprocess.run([\"git\", \"fetch\", \"origin\", \"main\", \"--tags\", \"--force\"], check=True)\n    head = subprocess.check_output([\"git\", \"rev-parse\", \"HEAD\"], text=True).strip()\n    current_main = subprocess.check_output(\n        [\"git\", \"rev-parse\", \"origin/main\"], text=True\n    ).strip()\n\n    if head != current_main:\n        publish = False\n        reason = \"A newer main commit exists; this successful dev build was superseded.\"\n    else:\n        tags = subprocess.check_output(\n            [\"git\", \"tag\", \"--list\", \"v[0-9]*.[0-9]*.[0-9]*\"], text=True\n        ).splitlines()\n\n        publish = new_release_allowed(version, tags)\n        reason = (f\"{tag} is eligible for canonical stable publishing.\"\n                  if publish else f\"{tag} already exists; use the current-stable rebuild.\")\nelse:\n    raise SystemExit(f\"Unknown release mode: {mode}\")\n\nwith open(os.environ[\"GITHUB_OUTPUT\"], \"a\", encoding=\"utf-8\") as out:\n    out.write(f\"version={version}\\n\")\n    out.write(f\"tag={tag}\\n\")\n    out.write(f\"publish={'true' if publish else 'false'}\\n\")\n    out.write(f\"reason={reason}\\n\")\n\nprint(reason or f\"Release context OK: {tag}\")"
REBUILD = "import json\nimport os\nimport re\nimport subprocess\nfrom pathlib import Path\n\nmode = os.environ[\"MODE\"]\nsubprocess.run([\"git\", \"fetch\", \"origin\", \"main\", \"--tags\", \"--force\"], check=True)\n\nhead = subprocess.check_output([\"git\", \"rev-parse\", \"HEAD\"], text=True).strip()\ncurrent_main = subprocess.check_output(\n    [\"git\", \"rev-parse\", \"origin/main\"], text=True\n).strip()\n\nfrom scripts.release_version import validate_source, tag_parts, new_release_allowed\nversion = validate_source()\n\ntag = f\"v{version}\"\nrebuild = True\nreason = \"\"\ntag_sha = \"\"\n\nif head != current_main:\n    rebuild = False\n    reason = \"A newer main commit exists; this run was superseded.\"\nelse:\n    tags = subprocess.check_output(\n        [\"git\", \"tag\", \"--list\", \"v[0-9]*.[0-9]*.[0-9]*\"], text=True\n    ).splitlines()\n\n    stable = [(parts, value) for value in tags if (parts := tag_parts(value)) is not None]\n\n    if tag not in tags:\n        rebuild = False\n        reason = (\n            f\"{tag} does not exist yet; the normal Release workflow will create it.\"\n        )\n    elif stable and max(parts for parts, _ in stable) > tuple(map(int, version.split(\".\"))):\n        latest_tag = max(stable)[1]\n        raise SystemExit(\n            f\"Refusing to rebuild {tag}: latest stable tag is {latest_tag}.\"\n        )\n    else:\n        tag_sha = subprocess.check_output(\n            [\"git\", \"rev-parse\", f\"refs/tags/{tag}^{{commit}}\"], text=True\n        ).strip()\n        if tag_sha == head and mode != \"manual\":\n            rebuild = False\n            reason = f\"{tag} already points at current main ({head[:12]}).\"\n        elif tag_sha == head:\n            reason = f\"Manual rebuild requested for {tag} at {head[:12]}.\"\n        else:\n            reason = (\n                f\"Rebuilding {tag}: tag is {tag_sha[:12]}, current main is {head[:12]}.\"\n            )\n\nwith open(os.environ[\"GITHUB_OUTPUT\"], \"a\", encoding=\"utf-8\") as out:\n    out.write(f\"version={version}\\n\")\n    out.write(f\"tag={tag}\\n\")\n    out.write(f\"head={head}\\n\")\n    out.write(f\"tag_sha={tag_sha}\\n\")\n    out.write(f\"rebuild={'true' if rebuild else 'false'}\\n\")\n    out.write(f\"reason={reason}\\n\")\n\nprint(reason)"

def original(code, flag, version, head, main, tags, target):
    def check_output(args, **kwargs):
        if args == ["git", "rev-parse", "HEAD"]:
            return head
        if args == ["git", "rev-parse", "origin/main"]:
            return main
        if args[:3] == ["git", "tag", "--list"]:
            return "\n".join(tags)
        if args == ["git", "rev-parse", f"refs/tags/v{version}^{{commit}}"]:
            return target
        raise AssertionError(args)
    def run(args, **kwargs):
        assert args == ["git", "fetch", "origin", "main", "--tags", "--force"], args
    with tempfile.TemporaryDirectory() as temp:
        out = Path(temp) / "output"
        with patch.dict(os.environ, {"MODE":"auto","GITHUB_OUTPUT":str(out)}), patch("scripts.release_version.validate_source", return_value=version), patch.object(subprocess,"run",side_effect=run), patch.object(subprocess,"check_output",side_effect=check_output), contextlib.redirect_stdout(io.StringIO()):
            try:
                exec(compile(code, "<original decision>", "exec"), {})
            except (ValueError, SystemExit):
                return "reject"
        result = dict(line.split("=",1) for line in out.read_text().splitlines())
        return result[flag] == "true"

def unified(version, head, main, tags, target):
    if head != main:
        return "superseded"
    try:
        publish = new_release_allowed(version, tags)
    except ValueError:
        return "reject"
    if publish:
        return "release"
    return "rebuild" if target != head else "already-current"

def gates():
    cases = [
        ("new", "0.3.19","a","a",["v0.3.18"],"", "release"),
        ("current","0.3.19","a","a",["v0.3.19"],"a","already-current"),
        ("rebuild","0.3.19","a","a",["v0.3.19"],"b","rebuild"),
        ("superseded","0.3.19","a","b",["v0.3.19"],"a","superseded"),
        ("older-missing","0.3.19","a","a",["v0.3.20"],"","reject"),
        ("older-present","0.3.19","a","a",["v0.3.19","v0.3.20"],"b","reject"),
        ("padded-history","0.3.19","a","a",["v0.03.019"],"","release"),
        ("no-tags","0.3.19","a","a",[],"","release"),
        ("dev-tag","0.3.19","a","a",["dev-build"],"","release"),
    ]
    for name, *args, expected in cases:
        pub = original(RELEASE,"publish",*args)
        rebuild = original(REBUILD,"rebuild",*args)
        decision = unified(*args)
        assert decision == expected, (name, decision)
        assert not (pub is True and rebuild is True), name
        assert (decision == "release") == (pub is True), name
        assert (decision == "rebuild") == (rebuild is True), name
        assert (decision == "reject") == ("reject" in (pub,rebuild)), name
        print(f"BENCHMARK gate case={name} result={decision} PASS", flush=True)
    print("BENCHMARK all automatic gate cases PASS (manual and tag entrypoints not consolidated)", flush=True)

def hash_file(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()

def lint():
    shared = runpy.run_path(str(ROOT / "scripts/benchmark-shared-build.py"))
    validation = runpy.run_path(str(ROOT / "scripts/benchmark-validation.py"))
    start = time.perf_counter()
    shared["prepare"]()
    shared["build"]("dev")
    shared["verify"]("dev")
    expected = shared["fingerprint"]()
    hashes = {p: hash_file(p) for p in shared["PACKAGE_PATHS"]("dev")}
    dev = shared["PACKAGE_PATHS"]("dev")[1]
    stable = shared["PACKAGE_PATHS"]("stable")[1]
    env = dict(os.environ, npm_config_cache=str(Path(os.environ["RUNNER_TEMP"])/"qol-gate-lint"))
    cmd = ["npx","--yes","--prefer-offline","web-ext@10.9.0"]
    def actual(path):
        with tempfile.TemporaryDirectory() as temp:
            with zipfile.ZipFile(path) as archive:
                archive.extractall(temp)
            return validation["run_lint"](cmd,temp,env,True)
    report = actual(dev)
    evidence = {"source":expected,"package":hash_file(dev),"validator":"web-ext@10.9.0","node":subprocess.check_output(["node","--version"],text=True).strip(),"report":validation["canonical_report"](report)}
    assert shared["reuse"](expected,hashes)
    shared["verify"]("stable")
    def require_evidence(path, source, tool):
        shared["require_fresh"](source)
        if source != evidence["source"] or tool != evidence["validator"] or hash_file(path) != evidence["package"]:
            raise RuntimeError("Lint evidence mismatch")
    require_evidence(stable, expected, "web-ext@10.9.0")
    candidate = time.perf_counter()-start
    audit_start = time.perf_counter()
    independent = actual(stable)
    assert validation["canonical_report"](independent) == evidence["report"]
    audit = time.perf_counter()-audit_start
    print(f"BENCHMARK shared-lint candidate_seconds={candidate:.3f} independent_audit_seconds={audit:.3f} report_parity=PASS",flush=True)
    for name, path, source, tool in [
        ("wrong-validator",stable,expected,"web-ext@different"),
        ("wrong-source",stable,"invalid","web-ext@10.9.0"),
        ("wrong-package",shared["PACKAGE_PATHS"]("stable")[0],expected,"web-ext@10.9.0")]:
        try:
            require_evidence(path,source,tool)
        except RuntimeError:
            print(f"BENCHMARK lint-evidence-negative {name} PASS",flush=True)
        else:
            raise AssertionError(name)
    original_bytes = stable.read_bytes()
    try:
        stable.write_bytes(original_bytes + b"tampered")
        try:
            require_evidence(stable,expected,"web-ext@10.9.0")
        except RuntimeError:
            print("BENCHMARK lint-evidence-negative tampered-archive PASS",flush=True)
        else:
            raise AssertionError("tampered archive accepted")
    finally:
        stable.write_bytes(original_bytes)
    require_evidence(stable,expected,"web-ext@10.9.0")
    print("BENCHMARK lint evidence audit PASS; both actual lints executed",flush=True)

if __name__ == "__main__":
    {"gates":gates,"lint":lint}[sys.argv[1]]()
