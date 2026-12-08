"""Regression tests for optimized build and guarded release planning (no network)."""
import copy
import hashlib
import json
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch
import zipfile

import build_extension as builder
import ci_build as ci
import ci_publish as pub

class ReleasePlanning(unittest.TestCase):
    version = "0.3.19"
    tag = "v0.3.19"
    def snapshot(self, target=None, main="a", newer=False, padded=False):
        tags = {}
        if target is not None:
            tags[self.tag] = {"raw": "raw-" + target, "commit": target}
        if newer:
            tags["v0.3.20"] = {"raw": "d", "commit": "d"}
        if padded:
            tags["v0.03.019"] = {"raw": "p", "commit": "p"}
        return {"main": main, "tags": tags}
    def plan(self, mode, **kwargs):
        return pub.decide(mode, self.version, "a", kwargs.pop("remote", self.snapshot()), **kwargs)
    def test_automatic(self):
        for snapshot, expected in (
            (self.snapshot(), "release"),
            (self.snapshot("a"), "skip"),
            (self.snapshot("b"), "rebuild"),
            (self.snapshot(main="b"), "skip"),
            (self.snapshot(padded=True), "release"),
        ):
            with self.subTest(expected=expected):
                self.assertEqual(self.plan("auto", remote=snapshot)["action"], expected)
        for snapshot in (self.snapshot(newer=True), self.snapshot("b", newer=True)):
            with self.assertRaises(RuntimeError):
                self.plan("auto", remote=snapshot)
    def test_manual_release_and_tag(self):
        for requested in (self.version, self.tag, "  "+self.tag+"  "):
            self.assertTrue(self.plan("manual-release", requested=requested)["eligible"])
        for requested in ("", "0.3.18", "v0.03.019"):
            with self.assertRaises(RuntimeError):
                self.plan("manual-release", requested=requested)
        with self.assertRaises(RuntimeError):
            self.plan("manual-release", requested=self.version, remote=self.snapshot("b"))
        self.assertTrue(self.plan("tag-release", event_tag=self.tag, remote=self.snapshot("a"))["eligible"])
        for remote, tag in ((self.snapshot(), self.tag), (self.snapshot("b"), self.tag), (self.snapshot("a"), "v0.3.18")):
            with self.assertRaises(RuntimeError):
                self.plan("tag-release", event_tag=tag, remote=remote)
    def test_manual_rebuild_and_dev(self):
        self.assertEqual(self.plan("manual-rebuild", remote=self.snapshot("a"))["action"], "rebuild")
        self.assertEqual(self.plan("manual-rebuild", remote=self.snapshot("b"))["action"], "rebuild")
        self.assertFalse(self.plan("manual-rebuild")["eligible"])
        self.assertFalse(self.plan("manual-rebuild", remote=self.snapshot("a", main="b"))["eligible"])
        self.assertFalse(self.plan("dev", remote=self.snapshot(main="b"))["eligible"])
        with self.assertRaises(RuntimeError):
            self.plan("manual-rebuild", remote=self.snapshot("b", newer=True))
    def test_late_change_and_raw_lease(self):
        plan = self.plan("auto", remote=self.snapshot("b"))
        with patch.object(pub, "live_plan", return_value=plan), patch.object(ci, "command") as cmd:
            self.assertEqual(pub.move_tag(plan), "a")
            cmd.assert_called_once_with("git", "push", "--force-with-lease=refs/tags/"+self.tag+":raw-b",
                                        "origin", "a:refs/tags/"+self.tag)
        for changed in (self.plan("auto", remote=self.snapshot("c")), self.plan("auto", remote=self.snapshot("b", main="c"))):
            with patch.object(pub, "live_plan", return_value=changed), patch.object(ci, "command") as cmd:
                with self.assertRaises(RuntimeError):
                    pub.move_tag(plan)
                cmd.assert_not_called()
        for snapshot in (self.snapshot("a", main="b"), self.snapshot("b"), self.snapshot()):
            with patch.object(pub, "remote_snapshot", return_value=snapshot):
                with self.assertRaises(RuntimeError):
                    pub.guard_published_tag(plan, "raw-a")

class BuildChecks(unittest.TestCase):
    def test_lock(self):
        lock = ci.lock_identity()
        self.assertEqual(lock["web_ext"], "10.9.0")
        self.assertEqual(len(lock["lock_sha256"]), 64)
    def test_lint_reports(self):
        report = {"summary": {"errors":0,"warnings":0,"notices":0}, "count":0, "errors":[], "warnings":[], "notices":[]}
        ci.report_ok(report)
        for change in ({"count":1}, {"errors":[{}]}, {"summary":{"errors":1,"warnings":0,"notices":0}}):
            with self.assertRaises(RuntimeError):
                ci.report_ok(dict(report, **change))
    def test_evidence_identity(self):
        record = {"firefox":{"sha256":"good"}}
        tool = dict(ci.lock_identity(),node="v22.1.0",npm="10.1.0")
        report = {"summary":{"errors":0,"warnings":0,"notices":0},"count":0,"errors":[],"warnings":[],"notices":[]}
        item = {"source":"src","sha256":"good","tool":tool,"report":report}
        evidence = {"lint":{"dev":item,"stable":dict(item,reused_from="dev")},"packages":{"dev":record}}
        ci.evidence_ok("stable",record,evidence,"src")
        for field,value in (("source","stale"),("sha256","bad"),("tool",dict(tool,lock_sha256="wrong")),("report",dict(report,count=1))):
            bad=copy.deepcopy(evidence)
            bad["lint"]["stable"][field]=value
            with self.assertRaises(RuntimeError):
                ci.evidence_ok("stable",record,bad,"src")
    def test_deterministic_archive(self):
        with tempfile.TemporaryDirectory() as tmp:
            root=Path(tmp)
            stage=root/"stage"
            stage.mkdir()
            (stage/"a.js").write_bytes(b"fixture")
            first,second=root/"a.zip",root/"b.zip"
            builder.make_zip(stage,first)
            (stage/"a.js").touch()
            builder.make_zip(stage,second)
            self.assertEqual(first.read_bytes(),second.read_bytes())
            with zipfile.ZipFile(first) as z:
                self.assertEqual(z.namelist(),["a.js"])
                self.assertEqual(z.getinfo("a.js").date_time,(1980,1,1,0,0,0))
                self.assertEqual(z.read("a.js"),b"fixture")
    def test_build_tool_excluded(self):
        for name in ("build/validation/package-lock.json","build/validation/package.json","scripts/ci_build.py","scripts/ci_publish.py"):
            self.assertFalse(builder.allowed_package_relative_path(Path(name)))

if __name__ == "__main__":
    unittest.main()
