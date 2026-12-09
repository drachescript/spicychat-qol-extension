import json
import os
import time
from pathlib import Path
from archive_and_purge import *
BACKUP = "be9abb65786f37aa250c321c8b019426cf540856"

def main():
    require(os.environ["GITHUB_REPOSITORY"] == REPO and os.environ["GITHUB_REF"] == "refs/heads/" + BRANCH, "Scope mismatch")
    require(git("rev-parse", "HEAD^") == BACKUP, "Wrong backup parent")
    require(not git("diff", "--name-only", BACKUP, "HEAD", "--", str(OUT)), "Backup changed")
    m = json.loads((OUT / "inventory.json").read_text())
    require(m["repository"] == REPO and m["workflow_count"] == len(TARGETS) == 21 and m["run_count"] == 26 and m["artifact_count"] == 8 and len(m["files"]) == 180, "Inventory mismatch")
    for f in m["files"]:
        p = OUT / f["path"]
        require(p.is_relative_to(OUT) and ".." not in p.parts and not p.is_symlink() and p.stat().st_size == f["bytes"] and digest(p) == f["sha256"], f"Invalid backup: {p}")
    print("Verified 180 archived evidence files", flush=True)
    verify_paths()
    saved = {w: json.loads((OUT / str(w) / "runs.json").read_text()) for w in TARGETS}
    pairs = {(w, r["id"]) for w, rows in saved.items() for r in rows}
    require(pairs == {(r["workflow_id"], r["run_id"]) for r in m["run_ids"]} and len(pairs) == 26, "Run allowlist mismatch")
    require(all(r != int(os.environ["GITHUB_RUN_ID"]) for _, r in pairs), "Cannot delete own run")
    def check(w):
        rows = inventory(w)
        require(set(fingerprint(rows)) <= set(fingerprint(saved[w])), f"Live run changed: {w}")
        for r in rows:
            rid = r["id"]
            old = json.loads((OUT / str(w) / str(rid) / "artifacts.json").read_text())
            require(artifact_fingerprint(artifacts(rid)) == artifact_fingerprint(old), f"Artifact inventory changed: {rid}")
        return rows
    for w, name in TARGETS.items():
        info = obj(f"actions/workflows/{w}")
        require(info["id"] == w and info["path"] == ".github/workflows/" + name, "Workflow identity mismatch")
        check(w)
        if info["state"] != "disabled_manually":
            api(f"actions/workflows/{w}/disable", "PUT")
        for _ in range(12):
            if obj(f"actions/workflows/{w}")["state"] == "disabled_manually":
                break
            time.sleep(5)
        else:
            raise RuntimeError(f"Disable not confirmed: {w}")
    print("All 21 retired workflows confirmed disabled", flush=True)
    live = [(w, r["id"]) for w in TARGETS for r in check(w)]
    for w, rid in live:
        require(obj(f"actions/workflows/{w}")["state"] == "disabled_manually", "Workflow re-enabled")
        r = obj(f"actions/runs/{rid}")
        require(r["workflow_id"] == w and fingerprint([r])[0] in fingerprint(saved[w]), "Run changed")
        api(f"actions/runs/{rid}", "DELETE")
        print(f"Deleted backed-up run {rid}", flush=True)
    for w in TARGETS:
        for _ in range(12):
            if not inventory(w):
                break
            time.sleep(5)
        else:
            raise RuntimeError(f"History still present: {w}")
    save_json(OUT / "purge-receipt.json", {"backup_commit": BACKUP, "disabled_workflow_ids": list(TARGETS), "deleted_run_ids": sorted(r for _, r in pairs), "remaining_runs": 0})
    Path(SELF_WORKFLOW).unlink()
    git("config", "user.name", "github-actions[bot]")
    git("config", "user.email", "41898282+github-actions[bot]@users.noreply.github.com")
    git("add", "--", str(OUT / "purge-receipt.json"), SELF_WORKFLOW)
    git("commit", "-m", "Record verified retired workflow history purge")
    git("push", "origin", "HEAD:refs/heads/" + BRANCH)
    require(git("ls-remote", "origin", "refs/heads/" + BRANCH).split()[0] == git("rev-parse", "HEAD"), "Receipt verification failed")
    print("Verified all 26 archived runs removed", flush=True)

if __name__ == "__main__":
    main()
