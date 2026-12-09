#!/usr/bin/env python3
"""One-time, allowlisted export then purge. Never touch retained workflow history."""
import hashlib
import json
import os
from pathlib import Path
import subprocess
import zipfile

REPO = "drachescript/spicychat-qol-extension"
BRANCH = "archive/retired-workflows"
BASE = f"repos/{REPO}"
TARGETS = {
    445316669: "build-performance-artifacts.yml",
    445302770: "build-performance-cache.yml",
    445349525: "build-performance-candidate.yml",
    445322659: "build-performance-combined.yml",
    445364481: "build-performance-dependencies.yml",
    445318389: "build-performance-gates.yml",
    445267112: "build-performance-lab.yml",
    445373306: "build-performance-locked-integration.yml",
    445316673: "build-performance-packaging.yml",
    445329850: "build-performance-paired.yml",
    445364482: "build-performance-regression.yml",
    445335995: "build-performance-release-safety.yml",
    445344332: "build-performance-reproducibility.yml",
    445308116: "build-performance-shared.yml",
    445316671: "build-performance-toolchain.yml",
    445284652: "build-performance-validation.yml",
    445390957: "export-verified-lint-lock.yml",
    445328086: "android-compatibility-notification-lab.yml",
    438675542: "one-time-branch-cleanup.yml",
    438742231: "remove-merged-fix-branch.yml",
    439647520: "remove-merged-ci-branch.yml",
}
SELF_WORKFLOW = ".github/workflows/auto-repair-feature-ownership.yml"
OUT = Path("archived-workflows/history")
MAX_FILE = 90 * 1024**2
MAX_TOTAL = 1024**3


def require(ok, message):
    if not ok:
        raise RuntimeError(message)


def git(*args):
    return subprocess.check_output(["git", *args], text=True).strip()


def api(endpoint, method="GET"):
    return subprocess.check_output(["gh", "api", "--method", method, f"{BASE}/{endpoint}"])


def obj(endpoint):
    return json.loads(api(endpoint))


def pages(endpoint, key):
    sep = "&" if "?" in endpoint else "?"
    rows = []
    total = None
    for page in range(1, 101):
        data = obj(f"{endpoint}{sep}per_page=100&page={page}")
        if total is None:
            total = data["total_count"]
        require(data["total_count"] == total, f"Inventory changed: {endpoint}")
        rows.extend(data[key])
        if len(rows) >= total:
            require(len(rows) == total and len({r["id"] for r in rows}) == total,
                    f"Invalid pagination: {endpoint}")
            return rows
        require(data[key], f"Incomplete inventory: {endpoint}")
    raise RuntimeError(f"Too many pages: {endpoint}")


def save_json(path, value):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(value, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")


def zip_download(endpoint, path):
    path.parent.mkdir(parents=True, exist_ok=True)
    # GitHub's documented archive endpoints return a short-lived redirect.
    # curl does not forward Authorization to another host by default.
    subprocess.run([
        "curl", "--fail", "--silent", "--show-error", "--location",
        "--retry", "2", "--max-time", "180",
        "-H", "Authorization: Bearer " + os.environ["GH_TOKEN"],
        "-H", "Accept: application/vnd.github+json",
        "-H", "X-GitHub-Api-Version: 2022-11-28",
        "-o", str(path), f"https://api.github.com/{BASE}/{endpoint}"
    ], check=True)
    require(0 < path.stat().st_size < MAX_FILE, f"Missing or oversized archive: {path}")
    with zipfile.ZipFile(path) as z:
        require(z.testzip() is None, f"Corrupt ZIP: {path}")
    print(f"Verified {path} ({path.stat().st_size:,} bytes)", flush=True)


def inventory(wid):
    return pages(f"actions/workflows/{wid}/runs", "workflow_runs")


def fingerprint(rows):
    return sorted((r["id"], r["workflow_id"], r["run_attempt"], r["updated_at"], r["status"]) for r in rows)


def artifact_fingerprint(rows):
    return sorted((r["id"], r["name"], r["size_in_bytes"], r["expired"], r.get("digest")) for r in rows)


def artifacts(rid):
    return pages(f"actions/runs/{rid}/artifacts", "artifacts")


def verify_paths():
    # Read all current branch trees. Never purge a workflow still defined on
    # a live branch, including Custom or newly created research branches.
    git("fetch", "--no-tags", "--depth=1", "origin", "+refs/heads/*:refs/remotes/origin/*")
    refs = git("for-each-ref", "--format=%(refname)", "refs/remotes/origin/").splitlines()
    for ref in refs:
        if ref.endswith("/HEAD"):
            continue
        paths = set(git("ls-tree", "-r", "--name-only", ref, "--", ".github/workflows").splitlines())
        overlap = paths & {".github/workflows/" + name for name in TARGETS.values()}
        require(not overlap, f"Retired workflow still defined on {ref}: {sorted(overlap)}")


def digest(path):
    return hashlib.file_digest(path.open("rb"), "sha256").hexdigest()


def commit_and_verify(message):
    git("add", "--", "archived-workflows", SELF_WORKFLOW)
    git("commit", "-m", message)
    commit = git("rev-parse", "HEAD")
    git("push", "origin", f"HEAD:refs/heads/{BRANCH}")
    remote = git("ls-remote", "origin", f"refs/heads/{BRANCH}").split()[0]
    require(remote == commit, "Remote archive commit verification failed")
    print(f"Verified remote backup commit: {commit}", flush=True)
    return commit


def main():
    require(os.environ.get("GITHUB_REPOSITORY") == REPO and
            os.environ.get("GITHUB_REF") == f"refs/heads/{BRANCH}", "Incorrect execution scope")
    require(git("rev-parse", "HEAD") == os.environ["GITHUB_SHA"], "Unexpected checkout")
    require(len(TARGETS) == 21 and not OUT.exists(), "Archive already exists or allowlist changed")
    git("config", "user.name", "github-actions[bot]")
    git("config", "user.email", "41898282+github-actions[bot]@users.noreply.github.com")
    verify_paths()
    inventory_by_workflow = {}
    artifact_by_run = {}
    all_runs = []
    total_artifacts = 0
    total_attempts = 0
    for wid, name in TARGETS.items():
        require(Path("archived-workflows", name).is_file(), f"Missing definition backup: {name}")
        w = obj(f"actions/workflows/{wid}")
        require(w["id"] == wid and w["path"] == ".github/workflows/" + name, "Workflow identity mismatch")
        folder = OUT / str(wid)
        save_json(folder / "workflow.json", w)
        rows = inventory(wid)
        inventory_by_workflow[wid] = fingerprint(rows)
        save_json(folder / "runs.json", rows)
        for row in rows:
            rid = row["id"]
            require(row["workflow_id"] == wid and row["status"] == "completed", f"Unexpected or running run: {rid}")
            require(rid != int(os.environ["GITHUB_RUN_ID"]), "Refusing to purge this maintenance run")
            d = folder / str(rid)
            full = obj(f"actions/runs/{rid}")
            require(fingerprint([full]) == fingerprint([row]), f"Run changed: {rid}")
            save_json(d / "run.json", full)
            for attempt in range(1, row["run_attempt"] + 1):
                p = d / f"attempt-{attempt}"
                details = obj(f"actions/runs/{rid}/attempts/{attempt}")
                jobs = pages(f"actions/runs/{rid}/attempts/{attempt}/jobs", "jobs")
                save_json(p / "run.json", details)
                save_json(p / "jobs.json", jobs)
                # No attempt logs exist for runs without any executed jobs.
                # Do not swallow missing logs for any run that has jobs.
                if jobs:
                    zip_download(f"actions/runs/{rid}/attempts/{attempt}/logs", p / "logs.zip")
                else:
                    save_json(p / "no-jobs.json", {"reason": "API reports zero jobs for this attempt"})
                total_attempts += 1
            arts = artifacts(rid)
            artifact_by_run[rid] = artifact_fingerprint(arts)
            save_json(d / "artifacts.json", arts)
            for art in arts:
                require(not art["expired"], f"Artifact expired: {art['id']}; refusing purge")
                require(art["size_in_bytes"] < MAX_FILE, f"Artifact too large for Git: {art['id']}")
                zip_download(f"actions/artifacts/{art['id']}/zip", d / "artifacts" / f"{art['id']}.zip")
                path = d / "artifacts" / f"{art['id']}.zip"
                if art.get("digest"):
                    require(art["digest"] == "sha256:" + digest(path), f"Artifact digest mismatch: {art['id']}")
                total_artifacts += 1
            all_runs.append((wid, rid))
            require(sum(p.stat().st_size for p in OUT.rglob("*") if p.is_file()) < MAX_TOTAL,
                    "Archive exceeds safe total size; no deletion")
    # Exact snapshot recheck, before any destructive action.
    for wid in TARGETS:
        require(fingerprint(inventory(wid)) == inventory_by_workflow[wid], f"Run inventory changed: {wid}")
    for _, rid in all_runs:
        require(artifact_fingerprint(artifacts(rid)) == artifact_by_run[rid], f"Artifact inventory changed: {rid}")
    files = sorted(p for p in OUT.rglob("*") if p.is_file())
    manifest = [{"path": p.relative_to(OUT).as_posix(), "bytes": p.stat().st_size,
                 "sha256": digest(p)} for p in files]
    save_json(OUT / "inventory.json", {
        "repository": REPO, "workflow_count": len(TARGETS), "run_count": len(all_runs),
        "attempt_count": total_attempts, "artifact_count": total_artifacts,
        "bytes": sum(x["bytes"] for x in manifest), "files": manifest,
        "run_ids": [{"workflow_id": w, "run_id": r} for w, r in all_runs],
        "note": "Original ZIP bytes; GitHub hosted run objects are not restorable via API."
    })
    for item in manifest:
        p = OUT / item["path"]
        require(p.stat().st_size == item["bytes"] and digest(p) == item["sha256"], "Backup checksum mismatch")
    print(f"All {len(all_runs)} runs, {total_attempts} attempts, {total_artifacts} artifacts backed up; {sum(x['bytes'] for x in manifest):,} bytes", flush=True)
    # Remove the temporary definition in the same commit. This does not
    # change the retained workflow definition on main or its enabled state.
    Path(SELF_WORKFLOW).unlink()
    backup = commit_and_verify("Archive retired workflow run metadata, logs and artifacts")
    for item in manifest:
        path = (OUT / item["path"]).as_posix()
        stored = subprocess.check_output(["git", "show", f"{backup}:{path}"])
        require(len(stored) == item["bytes"] and hashlib.sha256(stored).hexdigest() == item["sha256"],
                f"Committed archive mismatch: {path}")
    # No DELETE before the complete backup is remotely committed and verified.
    verify_paths()
    for wid, name in TARGETS.items():
        w = obj(f"actions/workflows/{wid}")
        require(w["path"] == ".github/workflows/" + name, "Identity changed")
        require(fingerprint(inventory(wid)) == inventory_by_workflow[wid], "Run inventory changed after backup")
    for _, rid in all_runs:
        require(artifact_fingerprint(artifacts(rid)) == artifact_by_run[rid], "Artifact inventory changed after backup")
    for wid in TARGETS:
        api(f"actions/workflows/{wid}/disable", "PUT")
        require(obj(f"actions/workflows/{wid}")["state"] == "disabled_manually", f"Disable failed: {wid}")
    for wid in TARGETS:
        require(fingerprint(inventory(wid)) == inventory_by_workflow[wid], "Run inventory changed after disable")
    deleted = []
    for wid, rid in all_runs:
        r = obj(f"actions/runs/{rid}")
        require(r["workflow_id"] == wid and fingerprint([r])[0] in inventory_by_workflow[wid], "Run changed before delete")
        api(f"actions/runs/{rid}", "DELETE")
        deleted.append(rid)
        print(f"Deleted backed-up run {rid} from retired workflow {wid}", flush=True)
    for wid in TARGETS:
        require(not inventory(wid), f"History still present: {wid}")
    save_json(OUT / "purge-receipt.json", {"backup_commit": backup, "disabled_workflow_ids": list(TARGETS),
                "deleted_run_ids": deleted, "remaining_runs": 0})
    # Temporary YAML was already removed; only add archive receipt now.
    git("add", "--", "archived-workflows/history/purge-receipt.json")
    git("commit", "-m", "Record verified retired workflow history purge")
    git("push", "origin", f"HEAD:refs/heads/{BRANCH}")
    require(git("ls-remote", "origin", f"refs/heads/{BRANCH}").split()[0] == git("rev-parse", "HEAD"),
            "Purge receipt push verification failed")
    print(f"Verified purge: {len(deleted)} runs; 21 retired workflow histories empty.", flush=True)


if __name__ == "__main__":
    main()
