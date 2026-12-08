#!/usr/bin/env python3
"""Release decisions and guarded publication. Only the production workflows invoke publish."""
from __future__ import annotations

import argparse
from datetime import datetime, timezone
import json
import os
from pathlib import Path
import re
import subprocess
import time

import ci_build as ci
from release_version import tag_parts, validate_source

MODES = ("dev", "auto", "manual-release", "tag-release", "manual-rebuild")

def remote_snapshot():
    text = subprocess.check_output(["git", "ls-remote", "origin", "refs/heads/main", "refs/tags/*"],
                                   cwd=ci.ROOT, text=True)
    refs = {}
    for line in text.splitlines():
        sha, name = line.split("\t", 1)
        ci.require(bool(re.fullmatch(r"[0-9a-f]{40}|[0-9a-f]{64}", sha)), "Invalid remote ref identity")
        ci.require(name not in refs, "Duplicate remote ref")
        refs[name] = sha
    ci.require("refs/heads/main" in refs, "Remote main is missing")
    tags = {}
    for name, sha in refs.items():
        if name.startswith("refs/tags/") and not name.endswith("^{}"):
            tags[name.removeprefix("refs/tags/")] = {
                "raw": sha, "commit": refs.get(name + "^{}", sha)}
    return {"main": refs["refs/heads/main"], "tags": tags}

def decide(mode, version, head, remote, requested="", event_tag=""):
    ci.require(mode in MODES, "Unknown release mode")
    tag = "dev-build" if mode == "dev" else "v" + version
    old = remote["tags"].get(tag, {"raw": "", "commit": ""})
    result = {"mode": mode, "version": version, "head": head, "tag": tag,
              "old_raw": old["raw"], "old_commit": old["commit"],
              "requested": requested, "event_tag": event_tag,
              "action": "publish", "eligible": True, "reason": ""}
    def skip(reason):
        return dict(result, action="skip", eligible=False, reason=reason)
    if mode in ("dev", "auto", "manual-rebuild") and head != remote["main"]:
        return skip("A newer main commit superseded this build.")
    if mode == "dev":
        return dict(result, action="dev")
    if mode == "manual-release":
        ci.require(requested.strip().removeprefix("v") == version, "Requested release version does not match manifest")
        ci.require(not old["raw"] or old["commit"] == head, "Existing stable tag points to a different commit")
        return dict(result, action="release")
    if mode == "tag-release":
        ci.require(event_tag == tag and old["raw"] and old["commit"] == head,
                   "Pushed tag does not match version and source commit")
        return dict(result, action="release")
    newest = max((parts for name in remote["tags"] if (parts := tag_parts(name)) is not None), default=(0,0,0))
    ci.require(tuple(map(int, version.split("."))) >= newest, "Refusing to publish an older automatic/current-stable version")
    if mode == "manual-rebuild":
        if not old["raw"]:
            return skip("Current stable tag does not exist; use the normal release workflow.")
        return dict(result, action="rebuild")
    if not old["raw"]:
        return dict(result, action="release")
    if old["commit"] == head:
        return skip("Current stable tag already points to this commit.")
    return dict(result, action="rebuild")

def live_plan(mode, requested="", event_tag=""):
    return decide(mode, validate_source(), ci.source_identity()["commit"], remote_snapshot(), requested, event_tag)

def save_plan(args):
    plan = live_plan(args.mode, args.requested, args.event_tag)
    args.file.write_bytes(ci.json_bytes(plan))
    print(json.dumps(plan, sort_keys=True), flush=True)
    if os.environ.get("GITHUB_OUTPUT"):
        with open(os.environ["GITHUB_OUTPUT"], "a", encoding="utf-8") as f:
            for key in ("version", "tag", "action"):
                f.write(f"{key}={plan[key]}\n")
            f.write(f"eligible={str(plan['eligible']).lower()}\n")

def recheck(plan):
    actual = live_plan(plan["mode"], plan["requested"], plan["event_tag"])
    ci.require(actual == plan and actual["eligible"], "Release plan changed; refuse stale publication: " + actual["reason"])

def move_tag(plan):
    # Use the raw remote ref (not a peeled annotated commit) as the lease.
    # A changed/deleted/newly created tag must fail rather than be overwritten.
    recheck(plan)
    ref = "refs/tags/" + plan["tag"]
    if plan["old_commit"] != plan["head"]:
        ci.command("git", "push", "--force-with-lease=" + ref + ":" + plan["old_raw"],
                   "origin", plan["head"] + ":" + ref)
        return plan["head"]
    return plan["old_raw"]

def guard_published_tag(plan, expected_raw):
    remote = remote_snapshot()
    tag = remote["tags"].get(plan["tag"])
    ci.require(tag == {"raw": expected_raw, "commit": plan["head"]}, "Remote tag changed during publication")
    if plan["mode"] in ("dev", "auto", "manual-rebuild"):
        ci.require(remote["main"] == plan["head"], "New main commit arrived during publication; abort stale asset upload")
    if plan["mode"] in ("auto", "manual-rebuild"):
        newest = max((parts for name in remote["tags"] if (parts := tag_parts(name)) is not None), default=(0,0,0))
        ci.require(tuple(map(int, plan["version"].split("."))) >= newest, "Newer stable version appeared during publication")

def gh(*args, check=True):
    return subprocess.run(["gh", "release", *map(str, args)], cwd=ci.ROOT, check=check)

def guard_files(files):
    for path, digest in files.items():
        ci.require(path.is_file() and ci.file_hash(path) == digest, f"Release input changed: {path}")

def asset_check(tag, assets):
    expected = {path.name: (path.stat().st_size, ci.file_hash(path)) for path in assets}
    for attempt in range(3):
        result = subprocess.run(["gh", "release", "view", tag, "--json", "assets"],
                                cwd=ci.ROOT, text=True, capture_output=True)
        if result.returncode == 0:
            found = {a["name"]: a for a in json.loads(result.stdout)["assets"]}
            if all(name in found and found[name]["size"] == size and
                   (not found[name].get("digest") or found[name]["digest"] == "sha256:" + digest)
                   for name, (size, digest) in expected.items()):
                print(f"Verified published asset names and sizes (and server digests when available): {tag}", flush=True)
                return
        if attempt < 2:
            time.sleep(attempt + 1)
    raise RuntimeError("Published release assets failed verification: " + tag)

def dev_notes(plan):
    date = datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M:%S UTC")
    head = plan["head"]
    repo = os.environ["GITHUB_REPOSITORY"]
    path = ci.DIST / "dev-release-notes.md"
    path.write_text(
        "This is an automatically generated development build of SpicyChat QoL containing the latest changes from the `main` branch.\n\n"
        "⚠️ **This is a testing build. It may contain unfinished changes, regressions or bugs.**\n"
        "Use it at your own risk.\n\n"
        f"- **Last build:** {date}\n- **Reference commit:** [`{head[:7]}`](https://github.com/{repo}/commit/{head})\n\n"
        "### Development downloads\n\n- `spicychat-qol-dev-chrome.zip`\n- `spicychat-qol-dev-firefox.zip`\n\n"
        "For normal/stable installs, use the Chrome Web Store or Firefox Add-ons release instead.\n",
        encoding="utf-8")
    return path

def publish(args):
    plan = json.loads(args.file.read_text(encoding="utf-8"))
    ci.require(plan["mode"] in MODES and plan["eligible"], "Publication requires an eligible release plan")
    # The automatic stable publisher receives only the same-workflow artifact;
    # verify checkout, source, version, all package bytes, checksums and lint proof.
    kind = "dev" if plan["mode"] == "dev" else "stable"
    evidence = ci.verify(kind, refresh_metadata=args.refresh_metadata)
    ci.require(evidence["producer"]["commit"] == plan["head"] and evidence["version"] == plan["version"], "Release plan and evidence differ")
    assets = list(ci.package_paths(kind).values())
    notes = dev_notes(plan) if kind == "dev" else ci.DIST / "RELEASE-NOTES.md"
    if kind == "stable":
        assets.append(ci.DIST / "SHA256SUMS.txt")
    hashes = {p: ci.file_hash(p) for p in [*assets, notes]}
    start = time.perf_counter()
    # Final read before the compare-and-swap tag write; a lease cannot lock main.
    guard_files(hashes)
    expected_raw = move_tag(plan)
    def guard():
        guard_files(hashes)
        guard_published_tag(plan, expected_raw)
    guard()
    tag = plan["tag"]
    if kind == "dev":
        edit = ["edit", tag, "--title", "Development build", "--notes-file", notes, "--prerelease", "--latest=false"]
        create = ["create", tag, "--verify-tag", "--title", "Development build", "--notes-file", notes, "--prerelease", "--latest=false"]
    else:
        title = "SpicyChat QoL v" + plan["version"]
        edit = ["edit", tag, "--title", title, "--latest"]
        create = ["create", tag, *assets, "--verify-tag", "--title", title, "--latest"]
        create += ["--generate-notes"] if plan["action"] == "rebuild" else ["--notes-file", notes]
    # Do not mistake a transient read error for absence. Try edit, then verified
    # creation, then retry edit if another publisher already created the release.
    updated = gh(*edit, check=False).returncode == 0
    created = False
    if not updated:
        guard()
        created = gh(*create, check=False).returncode == 0
        if not created:
            for attempt in range(1, 6):
                time.sleep(attempt * 2)
                guard()
                if gh(*edit, check=False).returncode == 0:
                    updated = True
                    break
            ci.require(updated, "Unable to create or update GitHub release")
    guard()
    if kind == "dev" or not created:
        gh("upload", tag, *assets, "--clobber")
    guard()
    asset_check(tag, assets)
    print(f"CI_TIMING stage=publish-{kind} seconds={time.perf_counter()-start:.3f}", flush=True)

def main():
    parser = argparse.ArgumentParser(description=__doc__)
    sub = parser.add_subparsers(dest="command", required=True)
    p = sub.add_parser("plan")
    p.add_argument("--mode", choices=MODES, required=True)
    p.add_argument("--requested", default="")
    p.add_argument("--event-tag", default="")
    p.add_argument("--file", type=Path, required=True)
    p = sub.add_parser("publish")
    p.add_argument("--file", type=Path, required=True)
    p.add_argument("--refresh-metadata", action="store_true")
    args = parser.parse_args()
    if args.command == "plan":
        save_plan(args)
    else:
        publish(args)

if __name__ == "__main__":
    main()
