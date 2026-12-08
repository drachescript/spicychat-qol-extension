"""Exercise original decision code and proposed late safety guards without remote writes."""
import contextlib
import io
import os
from pathlib import Path
import runpy
import subprocess
import tempfile
from unittest.mock import patch

ROOT = Path(__file__).resolve().parents[1]
gates = runpy.run_path(str(ROOT / "scripts/benchmark-release-gates.py"))
RELEASE, REBUILD = gates["RELEASE"], gates["REBUILD"]
VERSION = "0.3.19"
TAG = "v" + VERSION

def original(code, flag, mode, requested="", event_tag="", head="a", main="a", tags=None, target="a"):
    tags = [] if tags is None else tags
    def git_output(args, **kwargs):
        if args == ["git", "rev-parse", "HEAD"]:
            return head
        if args == ["git", "rev-parse", "origin/main"]:
            return main
        if args[:3] == ["git", "tag", "--list"]:
            return "\n".join(tags)
        if args == ["git", "rev-parse", f"refs/tags/{TAG}^{{commit}}"]:
            return target
        raise AssertionError(args)
    def git_run(args, **kwargs):
        assert args == ["git", "fetch", "origin", "main", "--tags", "--force"], args
    with tempfile.TemporaryDirectory() as temp:
        out = Path(temp) / "output"
        env = {"MODE":mode,"REQUESTED_VERSION":requested,"EVENT_TAG":event_tag,"GITHUB_OUTPUT":str(out)}
        with patch.dict(os.environ, env), patch("scripts.release_version.validate_source", return_value=VERSION), patch.object(subprocess,"run",side_effect=git_run), patch.object(subprocess,"check_output",side_effect=git_output), contextlib.redirect_stdout(io.StringIO()):
            try:
                exec(compile(code, "<original decision>", "exec"), {})
            except (ValueError, SystemExit):
                return "reject"
        return dict(line.split("=",1) for line in out.read_text().splitlines())[flag] == "true"

def legacy_cases():
    cases = [
        ("manual-canonical", RELEASE,"publish","manual",{"requested":VERSION},True),
        ("manual-prefixed", RELEASE,"publish","manual",{"requested":TAG},True),
        ("manual-trimmed", RELEASE,"publish","manual",{"requested":"  "+TAG+"  "},True),
        ("manual-mismatch", RELEASE,"publish","manual",{"requested":"0.3.20"},"reject"),
        ("manual-empty", RELEASE,"publish","manual",{},"reject"),
        ("tag-canonical", RELEASE,"publish","tag",{"event_tag":TAG},True),
        ("tag-mismatch", RELEASE,"publish","tag",{"event_tag":"v0.3.18"},"reject"),
        ("tag-padded", RELEASE,"publish","tag",{"event_tag":"v0.03.19"},"reject"),
        ("manual-rebuild-current", REBUILD,"rebuild","manual",{"tags":[TAG]},True),
        ("manual-rebuild-old-target", REBUILD,"rebuild","manual",{"tags":[TAG],"target":"b"},True),
        ("manual-rebuild-missing-tag", REBUILD,"rebuild","manual",{},False),
        ("manual-rebuild-superseded", REBUILD,"rebuild","manual",{"tags":[TAG],"main":"b"},False),
        ("manual-rebuild-newer-tag", REBUILD,"rebuild","manual",{"tags":[TAG,"v0.3.20"]},"reject"),
    ]
    for name,code,flag,mode,kwargs,expected in cases:
        result=original(code,flag,mode,**kwargs)
        assert result == expected, (name,result,expected)
        print(f"BENCHMARK legacy-entrypoint case={name} PASS",flush=True)

def final_guard(mode, head, main, original_tags, latest_tags, expected_target, actual_target, original_hash, actual_hash, validated):
    # Proposed additional check immediately before an authorized publisher.
    # This is a decision simulation, not an atomic remote publication guarantee.
    if not validated or original_hash != actual_hash:
        return "reject-validation"
    if mode in ("auto-release","auto-rebuild","manual-rebuild") and head != main:
        return "superseded"
    if expected_target != actual_target:
        return "tag-changed"
    if mode in ("auto-release","auto-rebuild","manual-rebuild"):
        from scripts.release_version import tag_parts
        current = tuple(map(int,VERSION.split(".")))
        if any(parts > current for tag in latest_tags if (parts := tag_parts(tag)) is not None):
            return "newer-version"
    if mode == "auto-release" and TAG in latest_tags:
        return "replan"
    if mode in ("auto-rebuild","manual-rebuild") and TAG not in latest_tags:
        return "replan"
    if mode in ("manual-release","tag-release") and actual_target not in ("",head):
        return "wrong-target"
    if mode == "tag-release" and actual_target != head:
        return "wrong-target"
    return "eligible"

def race_cases():
    base=dict(mode="auto-release",head="a",main="a",original_tags=[],latest_tags=[],expected_target="",actual_target="",original_hash="h",actual_hash="h",validated=True)
    cases=[
        ("unchanged",{},"eligible"),
        ("late-main-push",{"main":"b"},"superseded"),
        ("late-newer-version",{"latest_tags":["v0.3.20"]},"newer-version"),
        ("late-tag-creation",{"actual_target":"a","latest_tags":[TAG]},"tag-changed"),
        ("tag-list-changed",{"latest_tags":[TAG]},"replan"),
        ("validation-failed",{"validated":False},"reject-validation"),
        ("package-tampered",{"actual_hash":"other"},"reject-validation"),
        ("rebuild-unchanged",{"mode":"auto-rebuild","original_tags":[TAG],"latest_tags":[TAG],"expected_target":"b","actual_target":"b"},"eligible"),
        ("rebuild-target-moved",{"mode":"auto-rebuild","original_tags":[TAG],"latest_tags":[TAG],"expected_target":"b","actual_target":"c"},"tag-changed"),
        ("rebuild-tag-deleted",{"mode":"auto-rebuild","original_tags":[TAG],"expected_target":"b"},"tag-changed"),
        ("rebuild-superseded",{"mode":"auto-rebuild","main":"b"},"superseded"),
        ("manual-release-explicit-ref",{"mode":"manual-release","main":"b"},"eligible"),
        ("manual-release-wrong-tag",{"mode":"manual-release","expected_target":"b","actual_target":"b"},"wrong-target"),
        ("tag-release-matching",{"mode":"tag-release","expected_target":"a","actual_target":"a","latest_tags":[TAG]},"eligible"),
        ("tag-release-missing",{"mode":"tag-release"},"wrong-target"),
        ("tag-release-moved",{"mode":"tag-release","expected_target":"a","actual_target":"b","latest_tags":[TAG]},"tag-changed"),
    ]
    for name,changes,expected in cases:
        result=final_guard(**(base|changes))
        assert result == expected,(name,result,expected)
        print(f"BENCHMARK late-safety case={name} outcome={result} PASS",flush=True)

if __name__ == "__main__":
    gates["gates"]()
    legacy_cases()
    race_cases()
    print("BENCHMARK release safety simulation PASS; no remote writes",flush=True)
