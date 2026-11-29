"""Fixture tests for .github/scripts/ocir-retention-select.py. Run: python3 -I -m unittest discover tests/ocir-retention"""
import importlib.util
import json
import os
import subprocess
import sys
import tempfile
import unittest

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
SCRIPT = os.path.join(ROOT, ".github", "scripts", "ocir-retention-select.py")
spec = importlib.util.spec_from_file_location("sel", SCRIPT)
sel = importlib.util.module_from_spec(spec)
spec.loader.exec_module(sel)


def dg(n):
    return "sha256:" + format(n, "x").rjust(64, "0")


def imgs(n, tagged=True):
    return [{"id": "ocid.%d" % i, "digest": dg(i), "version": ("t%d" % i) if tagged else "",
             "time-created": "2026-01-%02dT00:00:00+00:00" % (i + 1), "lifecycle-state": "AVAILABLE"} for i in range(n)]


KUST = """apiVersion: kustomize.config.k8s.io/v1beta1
kind: Kustomization
images:
- digest: %s
  name: ghcr.io/eobryandev/portfolio-web
  newName: phx.ocir.io/ns/portfolio-web
- name: phx.ocir.io/ns/portfolio-api
  newName: phx.ocir.io/ns/portfolio-api
""" % dg(7)


class T(unittest.TestCase):
    def ids(self, plan):
        return {d["id"] for d in plan["delete"]}

    def test_fewer_than_10_deletes_nothing(self):
        p = sel.select(imgs(4), 10, dg(1))
        self.assertEqual(p["delete"], [])
        self.assertEqual(len(p["keep"]), 4)

    def test_deployed_older_than_10_newest_is_kept(self):
        p = sel.select(imgs(15), 10, dg(0), dg(2))  # 0 and 2 are among the oldest
        self.assertNotIn("ocid.0", self.ids(p))
        self.assertNotIn("ocid.2", self.ids(p))
        self.assertEqual(len(p["delete"]), 15 - 10 - 2)
        self.assertEqual({k["digest"] for k in p["keep"]} >= {dg(0), dg(2), dg(14), dg(5)}, True)

    def test_newest_10_kept_rest_deleted(self):
        p = sel.select(imgs(13), 10, dg(12))
        self.assertEqual(self.ids(p), {"ocid.0", "ocid.1", "ocid.2"})

    def test_untagged_orphan_is_candidate_only_if_not_kept(self):
        items = imgs(12, tagged=False)
        p = sel.select(items, 10, dg(11))
        self.assertEqual(self.ids(p), {"ocid.0", "ocid.1"})
        p = sel.select(items, 10, dg(0))
        self.assertEqual(self.ids(p), {"ocid.1"})

    def test_two_tags_one_digest_counts_once_and_is_kept_together(self):
        items = imgs(11)
        items.append(dict(items[10], id="ocid.extra", version="alias"))
        p = sel.select(items, 10, dg(10))
        self.assertEqual(self.ids(p), {"ocid.0"})
        self.assertIn("ocid.extra", [i for k in p["keep"] for i in k["ids"]])

    def test_unreadable_deployed_aborts(self):
        for bad in (None, "", "sha256:abc", "latest"):
            with self.assertRaises(SystemExit):
                sel.select(imgs(15), 10, bad)

    def test_invalid_previous_aborts(self):
        with self.assertRaises(SystemExit):
            sel.select(imgs(15), 10, dg(1), "junk")

    def test_empty_list(self):
        p = sel.select([], 10, dg(1))
        self.assertEqual((p["delete"], p["keep"]), ([], []))

    def test_zero_images_never_deployed_is_skipped_not_aborted(self):
        for dep in (None, "", "garbage"):
            p = sel.select([], 10, dep)
            self.assertTrue(p["skipped"])
            self.assertEqual(p["delete"], [])

    def test_repo_with_images_and_no_deployed_digest_still_aborts(self):
        with self.assertRaises(SystemExit):
            sel.select(imgs(3), 10, None)

    def test_deployed_absent_from_listing_is_reported(self):
        p = sel.select(imgs(12), 10, dg(99))
        self.assertFalse(p["deployed_in_registry"])  # workflow aborts on this when images exist

    def test_keep_zero_without_deployed_in_registry_aborts(self):
        with self.assertRaises(SystemExit):
            sel.select(imgs(3), 0, dg(99))

    def test_kustomization_parse(self):
        self.assertEqual(sel.digest_for("portfolio-web", KUST), dg(7))
        self.assertIsNone(sel.digest_for("portfolio-api", KUST))  # entry without digest
        self.assertIsNone(sel.digest_for("portfolio-api-migrator", KUST))

    def run_cli(self, *args):
        return subprocess.run([sys.executable, "-I", SCRIPT, *args], capture_output=True, text=True)

    def test_cli_abort_codes_and_output(self):
        with tempfile.TemporaryDirectory() as d:
            k = os.path.join(d, "k.yaml")
            open(k, "w").write(KUST)
            j = os.path.join(d, "i.json")
            json.dump({"data": {"items": imgs(12)}}, open(j, "w"))
            self.assertEqual(self.run_cli("digest", "portfolio-web", k).stdout.strip(), dg(7))
            self.assertEqual(self.run_cli("digest", "portfolio-api", k).returncode, 3)
            self.assertEqual(self.run_cli("select", j, "10", "").returncode, 4)
            e = os.path.join(d, "e.json")
            json.dump({"data": {"items": []}}, open(e, "w"))
            r0 = self.run_cli("select", e, "10", "")
            self.assertEqual(r0.returncode, 0)
            self.assertTrue(json.loads(r0.stdout)["skipped"])
            r = self.run_cli("select", j, "10", dg(0), "")
            self.assertEqual(r.returncode, 0)
            self.assertEqual(len(json.loads(r.stdout)["delete"]), 1)  # 0 protected -> only ocid.1 deleted


if __name__ == "__main__":
    unittest.main()
